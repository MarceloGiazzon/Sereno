import { DateTime } from "luxon";
import { calendarEditable, isValidTimezone } from "../../core/calendar";
import { MAX_TRACKS } from "../../core/limits";
import { parseMusicLink } from "../../core/links";
import { cryptoRandom } from "../../core/random";
import { prepareNote } from "../../core/reveal";
import { makeSlug } from "../../core/slug";
import { db } from "../db/client";
import type { Playlist, Track, TrackText } from "../db/schema";
import { env } from "../env";
import {
  gone,
  inviteRequired,
  limit,
  linkUnsupported,
  locked,
  notFound,
  validation,
} from "../http/errors";
import type {
  AddTrackInput,
  CreatePlaylistInput,
  PlaylistPatch,
  TrackPatch,
} from "../http/schemas";
import type { Executor } from "../repos/executor";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { checkInvite } from "../security/invite";
import { hashToken, newToken } from "../security/tokens";
import { lockedUpTo, toEditorView, type EditorView } from "../views/editor";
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
const NO_LANGUAGE = "und";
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

/** Sem trava: para leituras e para o que vem antes da rede. */
async function findPlaylist(x: Executor, token: string): Promise<Playlist> {
  const playlist = await playlistsRepo.findByEditTokenHash(x, hashToken(token));
  if (!playlist) throw notFound();
  return playlist;
}

/** Com trava, dentro de `db.transaction`. Token errado e token de outra playlist dão o mesmo 404. */
async function lockPlaylist(x: Executor, token: string): Promise<Playlist> {
  const playlist = await playlistsRepo.lockByEditTokenHash(x, hashToken(token));
  if (!playlist) throw notFound();
  return playlist;
}

/** Só o `/admin` mexe numa playlist removida pela moderação: o criador a vê, mas não a muda. */
function assertNotRemoved(playlist: Playlist) {
  if (playlist.status === "removed") throw gone();
}

async function readView(x: Executor, playlist: Playlist, now: Date): Promise<EditorView> {
  const tracks = await tracksRepo.listByPlaylist(x, playlist.id);
  const ids = tracks.map((track) => track.id);
  const [notes, textRows, listenerStarts] = await Promise.all([
    notesRepo.getMany(x, ids),
    textsRepo.getMany(x, ids),
    listenersRepo.listStarts(x, playlist.id),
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

export async function createPlaylist(
  input: CreatePlaylistInput,
  now: Date,
): Promise<{ editToken: string; editUrl: string }> {
  if (!checkInvite(input.inviteCode)) throw inviteRequired();
  const timezone = input.timezone ?? DEFAULT_TIMEZONE;
  if (!isValidTimezone(timezone)) throw validation("Fuso horário inválido.");

  // "Amanhã" é amanhã onde a pessoa está: às 23h em São Paulo já é outro dia em UTC.
  const startDate = DateTime.fromJSDate(now, { zone: timezone }).plus({ days: 1 }).toISODate();
  if (!startDate) throw validation("Fuso horário inválido.");

  const editToken = newToken();
  await playlistsRepo.insert(db, {
    slug: makeSlug("rascunho", cryptoRandom),
    editTokenHash: hashToken(editToken),
    timezone,
    releaseTime: DEFAULT_RELEASE_TIME,
    startDate,
    status: "draft",
  });
  return { editToken, editUrl: `${env().publicUrl}/e/${editToken}` };
}

export async function getEditor(token: string, now: Date): Promise<EditorView> {
  return readView(db, await findPlaylist(db, token), now);
}

export async function updatePlaylist(
  token: string,
  patch: PlaylistPatch,
  now: Date,
): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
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
        throw locked(
          playlist.calendarMode === "per_listener"
            ? "Alguém já começou a ouvir: o calendário não pode mais mudar."
            : "A primeira faixa já foi liberada: o calendário não pode mais mudar.",
        );
      }
    }
    if (playlist.status === "published" && patch.title !== undefined && blank(patch.title)) {
      throw validation("Uma playlist publicada precisa de título.");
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

    const updated =
      Object.keys(values).length > 0
        ? await playlistsRepo.update(tx, playlist.id, values)
        : playlist;
    if (!updated) throw notFound();
    return readView(tx, updated, now);
  });
}

export async function publish(token: string, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    // Idempotente: publicar de novo não troca o slug nem a data.
    if (playlist.status === "published") return readView(tx, playlist, now);

    if (blank(playlist.title)) throw validation("Dê um título à playlist antes de publicar.");
    if ((await tracksRepo.countByPlaylist(tx, playlist.id)) === 0) {
      throw validation("Adicione ao menos uma faixa antes de publicar.");
    }
    const published = await playlistsRepo.update(tx, playlist.id, {
      slug: makeSlug(playlist.title, cryptoRandom),
      status: "published",
      publishedAt: now,
    });
    if (!published) throw notFound();
    return readView(tx, published, now);
  });
}

export async function deletePlaylist(token: string): Promise<void> {
  await db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    await playlistsRepo.remove(tx, playlist.id);
  });
}

// --- Faixas ---

const limitReached = () => limit(`Uma playlist tem no máximo ${MAX_TRACKS} faixas.`);

export async function addTrack(
  token: string,
  input: AddTrackInput,
  now: Date,
): Promise<EditorView> {
  const draft = await findPlaylist(db, token);
  assertNotRemoved(draft);

  // O que dá para recusar sem rede vem antes dela.
  const url = parseMusicLink(input.url);
  if (!url) throw linkUnsupported("Cole o link de uma faixa do YouTube ou do Spotify.");
  const altUrl = blank(input.altUrl) ? null : input.altUrl!;
  if (altUrl !== null) {
    const alt = parseMusicLink(altUrl);
    if (!alt)
      throw linkUnsupported("O link alternativo não é de uma faixa do YouTube nem do Spotify.");
    if (alt.platform === url.platform) {
      throw linkUnsupported("O link alternativo precisa ser de outra plataforma.");
    }
  }
  if ((await tracksRepo.countByPlaylist(db, draft.id)) >= MAX_TRACKS) throw limitReached();

  const resolved = await Promise.all(
    [input.url, altUrl].flatMap((link) => (link === null ? [] : [resolveLink(link)])),
  );
  const youtube = resolved.find((link) => link.platform === "youtube");
  const spotify = resolved.find((link) => link.platform === "spotify");

  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    // Reconferido com a linha travada: outro pedido pode ter enchido a playlist durante a rede.
    if ((await tracksRepo.countByPlaylist(tx, playlist.id)) >= MAX_TRACKS) throw limitReached();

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
    return readView(tx, playlist, now);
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
  if (!parsed) throw linkUnsupported("Cole o link de uma faixa do YouTube ou do Spotify.");
  if (parsed.platform !== platform) {
    throw linkUnsupported(`Este campo é para um link do ${PLATFORM_NAME[platform]}.`);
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
    throw locked(
      "Esta faixa já foi liberada: só a letra, a tradução e as cifras ainda podem mudar.",
    );
  }
  return track;
}

export async function updateTrack(
  token: string,
  trackId: string,
  patch: TrackPatch,
  now: Date,
): Promise<EditorView> {
  const edits: LinkEdits = {};
  if (!blank(patch.youtubeUrl) || !blank(patch.spotifyUrl)) {
    // Antes da rede e sem trava: token, faixa e regra de edição já podem recusar o pedido.
    const early = await findPlaylist(db, token);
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
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    const track = await requireOpenFields(tx, playlist, trackId, patch, now);

    const values = trackValues(track, patch, edits, now);
    if (Object.keys(values).length > 0) await tracksRepo.update(tx, track.id, values);
    await saveNote(tx, track, patch.note);
    await saveTexts(tx, track, patch);
    return readView(tx, playlist, now);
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
    throw validation("A faixa precisa de pelo menos um link: não dá para tirar o único.");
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

/** Bilhete em branco apaga a linha de `track_notes`; o mesmo texto não embaralha de novo. */
async function saveNote(x: Executor, track: Track, body: string | undefined) {
  if (body === undefined) return;
  const current = (await notesRepo.getMany(x, [track.id])).get(track.id);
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

export async function deleteTrack(token: string, trackId: string, now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    const track = await findTrack(tx, playlist, trackId);
    if (track.position <= (await lockedPrefix(tx, playlist, now))) {
      throw locked("Esta faixa já foi liberada e não pode ser removida.");
    }
    await tracksRepo.remove(tx, track.id);
    await tracksRepo.renumber(tx, playlist.id);
    return readView(tx, playlist, now);
  });
}

/**
 * `ids` são só as faixas editáveis, na nova ordem. As travadas (sempre as primeiras posições)
 * ficam onde estão e as editáveis ocupam as seguintes.
 */
export async function reorderTracks(token: string, ids: string[], now: Date): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, token);
    assertNotRemoved(playlist);
    const tracks = await tracksRepo.listByPlaylist(tx, playlist.id);
    const starts = await listenersRepo.listStarts(tx, playlist.id);
    const fixed = lockedUpTo(playlist, tracks.length, starts, now);

    const stay = tracks.filter((track) => track.position <= fixed);
    const movable = new Set(
      tracks.filter((track) => track.position > fixed).map((track) => track.id),
    );
    if (
      ids.length !== movable.size ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => movable.has(id))
    ) {
      throw validation("Mande exatamente as faixas que ainda podem mudar de lugar, uma vez cada.");
    }
    await tracksRepo.reorder(tx, playlist.id, [...stay.map((track) => track.id), ...ids]);
    return readView(tx, playlist, now);
  });
}
