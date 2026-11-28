import { DateTime } from "luxon";
import { calendarEditable, isValidTimezone, releasedCount, timeline } from "../../core/calendar";
import { MAX_TRACKS } from "../../core/limits";
import { parseMusicLink } from "../../core/links";
import { cryptoRandom } from "../../core/random";
import { canScramble, planNote, prepareNote } from "../../core/reveal";
import { makeSlug } from "../../core/slug";
import { db } from "../db/client";
import type { Playlist, Track, TrackText } from "../db/schema";
import { env } from "../env";
import {
  accountRequired,
  gone,
  inviteRequired,
  limit,
  linkUnsupported,
  locked,
  notFound,
  unauthenticated,
  validation,
} from "../http/errors";
import type {
  AddTrackInput,
  CreatePlaylistInput,
  PlaylistPatch,
  TrackPatch,
} from "../http/schemas";
import type { EditorKey } from "../http/editor-key";
import type { Executor } from "../repos/executor";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as pushRepo from "../repos/push";
import * as repliesRepo from "../repos/replies";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { checkInvite, inviteNeeded } from "../security/invite";
import { hashToken, newToken } from "../security/tokens";
import {
  epilogueReached,
  lockedUpTo,
  MAX_EDITOR_REPLIES,
  noteLockedUpTo,
  toEditorView,
  type EditorView,
} from "../views/editor";
import { calendarConfigOf } from "../views/listener";
import { resolveLink, type ResolvedLink } from "./links";

// As regras do criador (01, "Regras de edição depois de publicar"; 05, "Criador"). O serviço não
// conhece HTTP, mas lança os `HttpError` de 05-api.md: o token errado é 404, a regra de edição
// violada é 409, e assim por diante. Toda mutação carrega a playlist pelo hash do token, trava a
// linha, confere as regras e grava numa transação só; a rede (oEmbed) fica sempre FORA da
// transação, para não segurar a trava durante uma chamada de até 5 s.

const DEFAULT_TIMEZONE = "America/Sao_Paulo";
const DEFAULT_RELEASE_TIME = "08:00";
/** Bilhete, letra e tradução têm idioma; a cifra não. `und` é o "indeterminado" do BCP 47. */
export const NO_LANGUAGE = "und";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLATFORM_NAME = { youtube: "YouTube", spotify: "Spotify" } as const;

const CALENDAR_FIELDS = [
  "timezone",
  "releaseTime",
  "startDate",
  "calendarMode",
  "dayLengthSeconds",
] as const;
/** Os campos da faixa que travam quando ela já foi liberada. Letra, tradução e cifra ficam de fora. */
const LOCKED_TRACK_FIELDS = ["title", "artist", "youtubeUrl", "spotifyUrl", "note"] as const;

// --- Carga e leitura ---

/**
 * Sem trava: para leituras e para o que vem antes da rede. A chave é o token de edição **ou** o id da playlist com a
 * sessão do dono (`EditorKey`, D12): token errado, id que não existe e id de outra conta dão o mesmo 404.
 */
export async function findPlaylist(x: Executor, key: EditorKey): Promise<Playlist> {
  const playlist =
    key.kind === "token"
      ? await playlistsRepo.findByEditTokenHash(x, hashToken(key.token))
      : await playlistsRepo.findOwned(x, key.playlistId, key.userId);
  if (!playlist) throw notFound();
  return playlist;
}

/** Com trava, dentro de `db.transaction`. Mesmo 404 de `findPlaylist`. */
export async function lockPlaylist(x: Executor, key: EditorKey): Promise<Playlist> {
  const playlist =
    key.kind === "token"
      ? await playlistsRepo.lockByEditTokenHash(x, hashToken(key.token))
      : await playlistsRepo.lockOwned(x, key.playlistId, key.userId);
  if (!playlist) throw notFound();
  return playlist;
}

/** Como este editor foi aberto e o que a conta da sessão pode fazer com a playlist (`EditorView.access`). */
function accessOf(playlist: Playlist, key: EditorKey) {
  return {
    via: key.kind === "owner" ? ("owner" as const) : ("token" as const),
    /** A playlist tem dono e é a conta desta sessão. */
    owned: playlist.ownerUserId !== null && playlist.ownerUserId === key.userId,
    /** Há sessão, a playlist não tem dono e o editor foi aberto pelo token: “Guardar na minha conta”. */
    canAttach: key.kind === "token" && key.userId !== null && playlist.ownerUserId === null,
  };
}

/** Só o `/admin` mexe numa playlist removida pela moderação: o criador a vê, mas não a muda. */
export function assertNotRemoved(playlist: Playlist) {
  if (playlist.status === "removed") throw gone();
}

export async function readView(
  x: Executor,
  playlist: Playlist,
  now: Date,
  key: EditorKey,
): Promise<EditorView> {
  const tracks = await tracksRepo.listByPlaylist(x, playlist.id);
  const ids = tracks.map((track) => track.id);
  const [notes, textRows, listenerStarts, replyItems, replyTotal, inviteRows] = await Promise.all([
    notesRepo.getMany(x, ids),
    textsRepo.getMany(x, ids),
    listenersRepo.listStarts(x, playlist.id),
    repliesRepo.listByPlaylist(x, playlist.id, MAX_EDITOR_REPLIES),
    repliesRepo.countByPlaylist(x, playlist.id),
    invitesRepo.listByPlaylist(x, playlist.id),
  ]);
  const texts = new Map<string, TrackText[]>();
  for (const row of textRows) texts.set(row.trackId, [...(texts.get(row.trackId) ?? []), row]);
  return toEditorView({
    playlist,
    tracks,
    notes,
    texts,
    listenerStarts,
    now,
    baseUrl: env().publicUrl,
    allowShortDays: env().ALLOW_SHORT_DAYS,
    replies: { items: replyItems, total: replyTotal },
    repliesBlocked: env().REPLIES_DISABLED,
    access: accessOf(playlist, key),
    invites: inviteRows,
  });
}

/** A última posição travada (ver `lockedUpTo`). */
async function lockedPrefix(x: Executor, playlist: Playlist, now: Date): Promise<number> {
  const [count, starts] = await Promise.all([
    tracksRepo.countByPlaylist(x, playlist.id),
    listenersRepo.listStarts(x, playlist.id),
  ]);
  return lockedUpTo(playlist, count, starts, now);
}

/** A última posição cujo bilhete já começou a se revelar (ver `noteLockedUpTo`): não move nem sai. */
async function revealPrefix(x: Executor, playlist: Playlist, now: Date): Promise<number> {
  const [count, starts] = await Promise.all([
    tracksRepo.countByPlaylist(x, playlist.id),
    listenersRepo.listStarts(x, playlist.id),
  ]);
  return noteLockedUpTo(playlist, count, starts, now);
}

/** Um id que não é UUID nem chega ao banco (o Postgres responderia com erro, não com "não achei"). */
async function findTrack(x: Executor, playlist: Playlist, trackId: string): Promise<Track> {
  const track = UUID.test(trackId)
    ? await tracksRepo.findInPlaylist(x, playlist.id, trackId)
    : undefined;
  if (!track) throw notFound();
  return track;
}

const blank = (value: string | null | undefined) => value == null || value.trim() === "";
const firstFilled = (values: string[]) => values.find((value) => value !== "") ?? "";

// --- Playlist ---

/**
 * Com `CREATE_REQUIRES_ACCOUNT=1` só quem está logado cria (`ACCOUNT_REQUIRED`); logado, a playlist nasce **da conta**
 * (`ownerUserId`) e o link de edição vem na resposta do mesmo jeito (o plano B de quem perde o acesso à conta).
 * O código de convite da instância, se houver, continua sendo pedido de quem está logado (R26-10).
 */
export function assertMayCreate(ownerUserId: string | null): void {
  if (env().CREATE_REQUIRES_ACCOUNT && ownerUserId === null) throw accountRequired();
}

/** Se a instância pede o código de convite agora. Só conta as playlists quando o limite grátis importa. */
export async function creatorInviteNeeded(): Promise<boolean> {
  const { CREATOR_INVITE_CODE: code, CREATOR_INVITE_FREE_PLAYLISTS: free } = env();
  if (!code) return false;
  if (free === 0) return true;
  return inviteNeeded(await playlistsRepo.countAll(db));
}

/** Barra a criação sem o código certo, quando ele é pedido. */
export async function assertInvite(inviteCode: string | undefined): Promise<void> {
  if ((await creatorInviteNeeded()) && !checkInvite(inviteCode)) throw inviteRequired();
}

/**
 * Duplicar (T73) dispensa o código porque quem tem o link de edição já passou por ele (R-18). Com playlists
 * grátis (`CREATOR_INVITE_FREE_PLAYLISTS` > 0) isso deixa de valer: a playlist pode ter nascido sem código, e
 * duplicá-la sem parar contornaria o limite. Então, só nesse caso, a cópia pede o código como uma criação (T144).
 */
export async function assertInviteForCopy(inviteCode: string | undefined): Promise<void> {
  if (env().CREATOR_INVITE_FREE_PLAYLISTS === 0) return;
  await assertInvite(inviteCode);
}

export async function createPlaylist(
  input: CreatePlaylistInput,
  now: Date,
  ownerUserId: string | null = null,
): Promise<{ editToken: string; editUrl: string }> {
  assertMayCreate(ownerUserId);
  await assertInvite(input.inviteCode);
  const timezone = input.timezone ?? DEFAULT_TIMEZONE;
  if (!isValidTimezone(timezone)) throw validation("error.timezone");

  // "Amanhã" é amanhã onde a pessoa está: às 23h em São Paulo já é outro dia em UTC.
  const startDate = DateTime.fromJSDate(now, { zone: timezone }).plus({ days: 1 }).toISODate();
  if (!startDate) throw validation("error.timezone");

  const editToken = newToken();
  await playlistsRepo.insert(db, {
    slug: makeSlug("rascunho", cryptoRandom),
    editTokenHash: hashToken(editToken),
    ownerUserId,
    timezone,
    releaseTime: DEFAULT_RELEASE_TIME,
    startDate,
    status: "draft",
  });
  return { editToken, editUrl: `${env().publicUrl}/e/${editToken}` };
}

export async function getEditor(key: EditorKey, now: Date): Promise<EditorView> {
  return readView(db, await findPlaylist(db, key), now, key);
}

export async function updatePlaylist(
  key: EditorKey,
  patch: PlaylistPatch,
  now: Date,
): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);

    if (CALENDAR_FIELDS.some((field) => patch[field] !== undefined)) {
      const [count, starts] = await Promise.all([
        tracksRepo.countByPlaylist(tx, playlist.id),
        listenersRepo.listStarts(tx, playlist.id),
      ]);
      const open = calendarEditable(
        playlist.status,
        calendarConfigOf(playlist),
        count,
        now,
        starts.length,
      );
      if (!open) {
        if (playlist.calendarMode === "per_listener") throw locked("error.calendarStarted");
        // Antes da liberação da faixa 1 só a revelação do bilhete dela já começou.
        const released = releasedCount(timeline(calendarConfigOf(playlist), count, now)) > 0;
        throw locked(released ? "error.calendarReleased" : "error.calendarRevealing");
      }
    }
    // No ar (publicada ou pausada) a playlist tem sempre um título.
    const live = playlist.status === "published" || playlist.status === "paused";
    if (live && patch.title !== undefined && blank(patch.title)) {
      throw validation("error.titleRequired");
    }
    // O epílogo trava como uma faixa liberada: depois que chegou para alguém, não muda.
    if (patch.epilogue !== undefined) {
      const [count, starts] = await Promise.all([
        tracksRepo.countByPlaylist(tx, playlist.id),
        listenersRepo.listStarts(tx, playlist.id),
      ]);
      if (epilogueReached(playlist, count, starts, now)) throw locked("error.epilogueLocked");
    }

    const values: playlistsRepo.PlaylistPatch = {};
    if (patch.title !== undefined) values.title = patch.title;
    if (patch.description !== undefined) {
      values.description = blank(patch.description) ? null : patch.description;
    }
    if (patch.creatorName !== undefined) {
      values.creatorName = blank(patch.creatorName) ? null : patch.creatorName;
    }
    if (patch.timezone !== undefined) values.timezone = patch.timezone;
    if (patch.releaseTime !== undefined) values.releaseTime = patch.releaseTime;
    if (patch.startDate !== undefined) values.startDate = patch.startDate;
    if (patch.calendarMode !== undefined) values.calendarMode = patch.calendarMode;
    if (patch.dayLengthSeconds !== undefined) values.dayLengthSeconds = patch.dayLengthSeconds;
    if (patch.epilogue !== undefined) {
      values.epilogue = blank(patch.epilogue) ? null : patch.epilogue;
    }
    if (patch.repliesEnabled !== undefined) values.repliesEnabled = patch.repliesEnabled;
    if (patch.theme !== undefined) values.theme = patch.theme;
    if (patch.audience !== undefined) {
      values.audience = patch.audience;
      // Passar a só para convidados tira os avisos de quem assinou antes: o aviso leva o título, e quem não tem
      // convite não pode mais saber dele (D14). Quem tem convite assina de novo.
      if (patch.audience === "invite" && playlist.audience !== "invite") {
        await pushRepo.removeByPlaylist(tx, playlist.id);
      }
    }

    const updated =
      Object.keys(values).length > 0
        ? await playlistsRepo.update(tx, playlist.id, values)
        : playlist;
    if (!updated) throw notFound();
    return readView(tx, updated, now, key);
  });
}

export async function publish(key: EditorKey, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    // Idempotente: publicar de novo não troca o slug nem a data.
    if (playlist.status === "published") return readView(tx, playlist, now, key);
    // Publicar de novo uma pausada (D7): o mesmo endereço e a mesma data de publicação. O relógio não parou (R26-11):
    // o que chegaria durante a pausa já aparece liberado.
    if (playlist.status === "paused") {
      const resumed = await playlistsRepo.update(tx, playlist.id, { status: "published" });
      if (!resumed) throw notFound();
      return readView(tx, resumed, now, key);
    }

    if (blank(playlist.title)) throw validation("error.publishTitle");
    if ((await tracksRepo.countByPlaylist(tx, playlist.id)) === 0) {
      throw validation("error.publishTracks");
    }
    // Só para convidados (D-027): o endereço é público mesmo com a página fechada, então não leva o título.
    const published = await playlistsRepo.update(tx, playlist.id, {
      slug: makeSlug(playlist.audience === "invite" ? "" : playlist.title, cryptoRandom),
      status: "published",
      publishedAt: now,
    });
    if (!published) throw notFound();
    return readView(tx, published, now, key);
  });
}

/**
 * Despublicar é pausar (D7): o endereço e as travas de edição ficam como estão, quem abre o link vê que a playlist está
 * pausada e os avisos param. Só de uma publicada; um rascunho ou uma pausada dá 409 (`error.cannotUnpublish`), e uma
 * removida pela moderação, 410.
 */
export async function unpublish(key: EditorKey, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    if (playlist.status !== "published") throw locked("error.cannotUnpublish");
    const paused = await playlistsRepo.update(tx, playlist.id, { status: "paused" });
    if (!paused) throw notFound();
    return readView(tx, paused, now, key);
  });
}

export async function deletePlaylist(key: EditorKey): Promise<void> {
  await db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    await playlistsRepo.remove(tx, playlist.id);
  });
}

// --- Respostas ao bilhete (T78) ---

/**
 * Apaga uma resposta desta playlist; uma de outra playlist ou que já sumiu dá 404. Vale também na
 * playlist removida pela moderação: apagar o que quem ouve escreveu não muda nada que é público.
 */
export async function deleteReply(key: EditorKey, replyId: string, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    if (!UUID.test(replyId) || !(await repliesRepo.remove(tx, playlist.id, replyId))) {
      throw notFound();
    }
    return readView(tx, playlist, now, key);
  });
}

/** Apaga todas as respostas da playlist (inclusive as que a view não chegou a mostrar). */
export async function deleteAllReplies(key: EditorKey, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    await repliesRepo.removeAll(tx, playlist.id);
    return readView(tx, playlist, now, key);
  });
}

// --- Faixas ---

const limitReached = () => limit("error.trackLimit", { max: MAX_TRACKS });

export async function addTrack(
  key: EditorKey,
  input: AddTrackInput,
  now: Date,
): Promise<EditorView> {
  const draft = await findPlaylist(db, key);
  assertNotRemoved(draft);

  // O que dá para recusar sem rede vem antes dela.
  const url = parseMusicLink(input.url);
  if (!url) throw linkUnsupported("error.linkPaste");
  const altUrl = blank(input.altUrl) ? null : input.altUrl!;
  if (altUrl !== null) {
    const alt = parseMusicLink(altUrl);
    if (!alt) throw linkUnsupported("error.altNotTrack");
    if (alt.platform === url.platform) {
      throw linkUnsupported("error.altSamePlatform");
    }
  }
  if ((await tracksRepo.countByPlaylist(db, draft.id)) >= MAX_TRACKS) throw limitReached();

  const resolved = await Promise.all(
    [input.url, altUrl].flatMap((link) => (link === null ? [] : [resolveLink(link)])),
  );
  const youtube = resolved.find((link) => link.platform === "youtube");
  const spotify = resolved.find((link) => link.platform === "spotify");

  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    // Reconferido com a linha travada: outro pedido pode ter enchido a playlist durante a rede.
    const count = await tracksRepo.countByPlaylist(tx, playlist.id);
    if (count >= MAX_TRACKS) throw limitReached();
    // Depois do epílogo, uma faixa nova o empurraria para o dia seguinte, já tendo sido lido (R-21).
    if (epilogueReached(playlist, count, await listenersRepo.listStarts(tx, playlist.id), now)) {
      throw locked("error.epilogueReleased");
    }

    await tracksRepo.insertAtEnd(tx, playlist.id, {
      title: firstFilled(resolved.map((link) => link.title)),
      artist: firstFilled(resolved.map((link) => link.artist)),
      coverUrl: resolved.find((link) => link.coverUrl)?.coverUrl ?? null,
      youtubeId: youtube?.id ?? null,
      youtubeStart: youtube?.start ?? 0,
      youtubeMusic: youtube?.music ?? false,
      spotifyId: spotify?.id ?? null,
      linkStatus: "ok", // o oEmbed acabou de responder
      linkCheckedAt: now,
    });
    return readView(tx, playlist, now, key);
  });
}

/** Um link novo já interpretado. `meta` só vem quando o oEmbed foi consultado. */
interface LinkEdit {
  id: string;
  start: number;
  music: boolean;
  meta: ResolvedLink | null;
}
interface LinkEdits {
  youtube?: LinkEdit;
  spotify?: LinkEdit;
}

/**
 * O campo `youtubeUrl` só aceita link do YouTube, e o `spotifyUrl` só do Spotify. Sem `wantMeta`
 * (o pedido já traz título e artista), um link comum nem sai para a rede; o `spotify.link` sai
 * de qualquer jeito, porque só o redirecionamento revela o id.
 */
async function linkEdit(
  platform: keyof typeof PLATFORM_NAME,
  url: string,
  wantMeta: boolean,
): Promise<LinkEdit> {
  const parsed = parseMusicLink(url);
  if (!parsed) throw linkUnsupported("error.linkPaste");
  if (parsed.platform !== platform) {
    throw linkUnsupported("error.wrongPlatform", { platform: PLATFORM_NAME[platform] });
  }
  if (!wantMeta && parsed.id !== null) {
    return parsed.platform === "youtube"
      ? { id: parsed.id, start: parsed.start, music: parsed.music, meta: null }
      : { id: parsed.id, start: 0, music: false, meta: null };
  }
  const meta = await resolveLink(url);
  return { id: meta.id, start: meta.start, music: meta.music, meta };
}

/** 404 se a faixa não é desta playlist; 409 se ela já foi liberada e o pedido mexe no que trava. */
async function requireOpenFields(
  x: Executor,
  playlist: Playlist,
  trackId: string,
  patch: TrackPatch,
  now: Date,
): Promise<Track> {
  const track = await findTrack(x, playlist, trackId);
  const touchesLocked = LOCKED_TRACK_FIELDS.some((field) => patch[field] !== undefined);
  if (touchesLocked && track.position <= (await lockedPrefix(x, playlist, now))) {
    throw locked("error.trackReleased");
  }
  return track;
}

export async function updateTrack(
  key: EditorKey,
  trackId: string,
  patch: TrackPatch,
  now: Date,
): Promise<EditorView> {
  const edits: LinkEdits = {};
  if (!blank(patch.youtubeUrl) || !blank(patch.spotifyUrl)) {
    // Antes da rede e sem trava: token, faixa e regra de edição já podem recusar o pedido.
    const early = await findPlaylist(db, key);
    assertNotRemoved(early);
    await requireOpenFields(db, early, trackId, patch, now);

    // Título e artista no mesmo pedido: o criador já decidiu, não há o que buscar.
    const wantMeta = patch.title === undefined || patch.artist === undefined;
    const [youtube, spotify] = await Promise.all([
      blank(patch.youtubeUrl) ? undefined : linkEdit("youtube", patch.youtubeUrl!, wantMeta),
      blank(patch.spotifyUrl) ? undefined : linkEdit("spotify", patch.spotifyUrl!, wantMeta),
    ]);
    if (youtube) edits.youtube = youtube;
    if (spotify) edits.spotify = spotify;
  }

  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const track = await requireOpenFields(tx, playlist, trackId, patch, now);

    const values = trackValues(track, patch, edits, now);
    if (Object.keys(values).length > 0) await tracksRepo.update(tx, track.id, values);
    await saveNote(tx, playlist, track, patch.note, now);
    await saveTexts(tx, track, patch);
    return readView(tx, playlist, now, key);
  });
}

/** Os campos da linha `tracks` que o pedido muda, já com os links novos aplicados. */
function trackValues(
  track: Track,
  patch: TrackPatch,
  edits: LinkEdits,
  now: Date,
): tracksRepo.TrackPatch {
  const values: tracksRepo.TrackPatch = {};

  // `null` (ou texto em branco) tira o link; sobra a outra plataforma, ou o pedido é recusado.
  const youtubeId = edits.youtube
    ? edits.youtube.id
    : patch.youtubeUrl !== undefined
      ? null
      : track.youtubeId;
  const spotifyId = edits.spotify
    ? edits.spotify.id
    : patch.spotifyUrl !== undefined
      ? null
      : track.spotifyId;
  if (youtubeId === null && spotifyId === null) {
    throw validation("error.lastLink");
  }
  if (patch.youtubeUrl !== undefined) {
    values.youtubeId = youtubeId;
    values.youtubeStart = edits.youtube?.start ?? 0;
    values.youtubeMusic = edits.youtube?.music ?? false;
  }
  if (patch.spotifyUrl !== undefined) values.spotifyId = spotifyId;

  // Link novo: o que o oEmbed trouxe preenche o que o pedido não disse (sem apagar com vazio).
  const metas = [edits.youtube?.meta, edits.spotify?.meta].filter((meta) => !!meta);
  if (edits.youtube || edits.spotify) {
    values.linkStatus = metas.length > 0 ? "ok" : "unknown";
    values.linkCheckedAt = metas.length > 0 ? now : null;
  } else if (patch.youtubeUrl !== undefined || patch.spotifyUrl !== undefined) {
    // Tirou um link e não pôs outro: o aviso "Link indisponível" podia ser do que saiu. Volta a
    // "não sei" e a checagem de links olha de novo (as nunca checadas vão na frente).
    values.linkStatus = "unknown";
    values.linkCheckedAt = null;
  }
  if (metas.length > 0) {
    values.title = firstFilled(metas.map((meta) => meta.title)) || track.title;
    values.artist = firstFilled(metas.map((meta) => meta.artist)) || track.artist;
    values.coverUrl = metas.find((meta) => meta.coverUrl)?.coverUrl ?? null;
  }
  if (patch.title !== undefined) values.title = patch.title;
  if (patch.artist !== undefined) values.artist = patch.artist;
  return values;
}

/** O bilhete desta faixa já apareceu embaralhado para alguém (ver `noteLockedUpTo`)? */
async function noteRevealStarted(
  x: Executor,
  playlist: Playlist,
  track: Track,
  now: Date,
): Promise<boolean> {
  const [count, starts] = await Promise.all([
    tracksRepo.countByPlaylist(x, playlist.id),
    listenersRepo.listStarts(x, playlist.id),
  ]);
  return track.position <= noteLockedUpTo(playlist, count, starts, now);
}

const sameList = (a: readonly unknown[] | null, b: readonly unknown[] | null) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Bilhete em branco apaga a linha de `track_notes`; o mesmo texto não embaralha de novo.
 *
 * Depois que alguém o viu embaralhado, o bilhete não muda nem sai: um sorteio novo do mesmo texto,
 * comparado com o anterior, ajuda a deduzir a ordem (D-021, A2). Só passa o que deixa as mesmas peças
 * (espaços a mais ou a menos), e aí o sorteio fica. Pôr um bilhete onde não havia é um sorteio só.
 */
async function saveNote(
  x: Executor,
  playlist: Playlist,
  track: Track,
  body: string | undefined,
  now: Date,
) {
  if (body === undefined) return;
  const current = (await notesRepo.getMany(x, [track.id])).get(track.id);
  if (current && canScramble(current) && (await noteRevealStarted(x, playlist, track, now))) {
    const plan = planNote(body);
    const samePieces =
      !blank(body) &&
      plan.mode === current.mode &&
      sameList(plan.tokens, current.tokens) &&
      sameList(plan.groups, current.groups);
    if (!samePieces) throw locked("error.noteRevealing");
    if (current.body !== body) {
      await notesRepo.upsert(x, track.id, {
        body,
        mode: current.mode,
        tokens: current.tokens,
        initialOrder: current.initialOrder,
        settleOrder: current.settleOrder,
        tokenIds: current.tokenIds,
        groups: current.groups,
      });
    }
    return;
  }
  if (blank(body)) {
    if (current) await notesRepo.remove(x, track.id);
  } else if (current?.body !== body) {
    // Texto novo, permutação nova: quem olhava a revelação verá as palavras se reembaralharem.
    await notesRepo.upsert(x, track.id, { body, ...prepareNote(body) });
  }
}

/** Letra, tradução e cifra: `null` ou corpo em branco apaga; senão grava. Valem mesmo depois da liberação. */
async function saveTexts(x: Executor, track: Track, patch: TrackPatch) {
  const edits = [
    ["lyrics", patch.lyrics],
    ["translation", patch.translation],
    ["chords", patch.chords],
  ] as const;
  for (const [kind, value] of edits) {
    if (value === undefined) continue;
    if (value === null || blank(value.body)) {
      await textsRepo.remove(x, track.id, kind);
    } else {
      const lang = "lang" in value ? value.lang : NO_LANGUAGE;
      await textsRepo.upsert(x, track.id, kind, lang, value.body);
    }
  }
}

export async function deleteTrack(key: EditorKey, trackId: string, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const track = await findTrack(tx, playlist, trackId);
    if (track.position <= (await lockedPrefix(tx, playlist, now))) {
      throw locked("error.removeReleased");
    }
    // Apagar a faixa em revelação e pô-la de novo com o mesmo texto daria um segundo sorteio (D-021).
    if (track.position <= (await revealPrefix(tx, playlist, now))) {
      throw locked("error.removeRevealing");
    }
    await tracksRepo.remove(tx, track.id);
    await tracksRepo.renumber(tx, playlist.id);
    return readView(tx, playlist, now, key);
  });
}

/**
 * `ids` são só as faixas que ainda se movem (as que a `EditorView` marca `movable`), na nova ordem. As
 * travadas, liberadas ou com o bilhete em revelação (sempre as primeiras posições), ficam onde estão e
 * as outras ocupam as seguintes. Incluir uma faixa em revelação é 409: mudá-la de lugar destravaria o
 * bilhete dela (D-021).
 */
export async function reorderTracks(key: EditorKey, ids: string[], now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const tracks = await tracksRepo.listByPlaylist(tx, playlist.id);
    const starts = await listenersRepo.listStarts(tx, playlist.id);
    const released = lockedUpTo(playlist, tracks.length, starts, now);
    const fixed = noteLockedUpTo(playlist, tracks.length, starts, now);
    const revealing = new Set(
      tracks
        .filter((track) => track.position > released && track.position <= fixed)
        .map((track) => track.id),
    );
    if (ids.some((id) => revealing.has(id))) throw locked("error.moveRevealing");

    const stay = tracks.filter((track) => track.position <= fixed);
    const movable = new Set(
      tracks.filter((track) => track.position > fixed).map((track) => track.id),
    );
    if (
      ids.length !== movable.size ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => movable.has(id))
    ) {
      throw validation("error.reorderSet");
    }
    await tracksRepo.reorder(tx, playlist.id, [...stay.map((track) => track.id), ...ids]);
    return readView(tx, playlist, now, key);
  });
}

/**
 * “Guardar na minha conta”: dá a playlist, aberta pelo **link de edição**, à conta da sessão. Só se ainda não tem dono:
 * a mesma conta de novo não muda nada, e uma playlist que já é de outra conta dá 409 (`LOCKED`). Sem sessão, 401. O dono
 * passa a abrir o editor por `/e/<id>` sem guardar o link.
 */
export async function attachPlaylist(key: EditorKey, now: Date): Promise<EditorView> {
  if (key.kind !== "token") throw notFound(); // quem já é dono não precisa guardar nada
  if (key.userId === null) throw unauthenticated();
  const userId = key.userId;
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    if (playlist.ownerUserId === userId) return readView(tx, playlist, now, key);
    if (playlist.ownerUserId !== null) throw locked("error.ownedByOther");
    const owned = (await playlistsRepo.setOwner(tx, playlist.id, userId)) ?? playlist;
    return readView(tx, owned, now, key);
  });
}
