import { revealStartAt } from "../../core/calendar";
import type { RevealPayload } from "../../core/reveal";
import { db } from "../db/client";
import type { Invite, Playlist, TrackText } from "../db/schema";
import { env } from "../env";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as playlistsRepo from "../repos/playlists";
import * as textsRepo from "../repos/texts";
import * as tracksRepo from "../repos/tracks";
import { hashToken, newToken } from "../security/tokens";
import { ANONYMOUS, listenerAccess, type ListenerWho } from "./access";
import {
  calendarConfigOf,
  releasedReveal,
  toListenerView,
  toPausedView,
  type ListenerView,
  type PausedView,
} from "../views/listener";

// Este serviço não conhece HTTP: devolve resultados tipados e a rota traduz (not-found → 404,
// gone → 410). Tudo o que sai para o ouvinte passa por `toListenerView`.

/**
 * Sem acesso a uma playlist só para convidados (12 · 8.6): a rota responde 403 `ACCESS_REQUIRED`. Nenhum campo da
 * playlist vai junto.
 */
export type Forbidden = { kind: "forbidden" };

/**
 * `forbidden` na página traz `previewPath` só quando quem olha é o **dono** logado (R26-12): o caminho da prévia dele,
 * `/e/<id>/previa`. Para qualquer outra pessoa é `null`, e nada mais da playlist.
 */
export type PageForbidden = { kind: "forbidden"; previewPath: string | null };

export type ListenerPageResult =
  ListenerView | PausedView | PageForbidden | { kind: "not-found" } | { kind: "gone" };

/** Estado do bilhete de uma faixa, como o endpoint de 05-api.md devolve. */
export type NoteState =
  | { phase: "locked"; revealStartAt: string }
  | { phase: "revealing"; reveal: RevealPayload | null }
  /** `reveal`: o bilhete inteiro, para o cartão assentar as últimas peças (R-13). Nunca traz a música. */
  | { phase: "released"; reveal?: RevealPayload };

export type NoteStateResult =
  { kind: "not-found" } | { kind: "gone" } | Forbidden | { kind: "ok"; state: NoteState };

export type StartResult =
  | { kind: "not-found" }
  | { kind: "gone" }
  | Forbidden
  | { kind: "not-per-listener" }
  | { kind: "already-started" }
  | { kind: "started"; token: string };

/** O formato de `newToken()`. O resto é lixo no cookie e nem chega ao banco. */
const TOKEN_SHAPE = /^[0-9a-zA-Z]{24}$/;

type Raw = { playlist: Playlist } | { kind: "not-found" } | { kind: "gone" };

/**
 * A playlist de um slug como o ouvinte a encontra: rascunho não existe para ele (404) e a removida pela moderação dá
 * 410. A pausada vem como qualquer outra: quem decide o que fazer com ela é cada chamador, **depois** do portão.
 */
export async function findRaw(slug: string): Promise<Raw> {
  const playlist = await playlistsRepo.findBySlug(db, slug);
  if (!playlist || playlist.status === "draft") return { kind: "not-found" };
  if (playlist.status === "removed") return { kind: "gone" };
  return { playlist };
}

/** `invite` é o convite resgatado que deu a vez a quem pede, se houve um: o modo presente o segue (T131). */
type Loaded =
  | { playlist: Playlist; invite: Invite | null }
  | { kind: "not-found" }
  | { kind: "gone" }
  | Forbidden;

/**
 * Tudo o que age sobre a playlist (nota, começar, avisos, resposta, denúncia, feed, .ics). A ordem é a de 12 · 8.6:
 * rascunho e removida, **depois o portão** (uma playlist só para convidados, sem acesso, é `forbidden`, e isso vale
 * também para a pausada: não se diz que ela está pausada a quem não é convidado), depois a pausa, que é 404 como um
 * rascunho. Quem mostra a mensagem de pausada é `getListenerPage`.
 */
export async function loadPlaylist(slug: string, who: ListenerWho = ANONYMOUS): Promise<Loaded> {
  const found = await findRaw(slug);
  if (!("playlist" in found)) return found;
  const access = await listenerAccess(db, found.playlist, who);
  if (!access.ok) return { kind: "forbidden" };
  if (found.playlist.status === "paused") return { kind: "not-found" };
  return { playlist: found.playlist, invite: access.invite };
}

/**
 * O ouvinte de quem pede, só no modo presente. Vem **primeiro** do cookie `sereno_l_<slug>` (só se for desta playlist); sem
 * ele, do convite resgatado (`invite.listenerId`): quem abriu o convite com a conta começou num aparelho e continua no
 * outro, no mesmo dia (12 · 5.3 e T131).
 */
export async function findListener(
  playlist: Playlist,
  token?: string | null,
  invite?: Pick<Invite, "listenerId"> | null,
) {
  if (playlist.calendarMode !== "per_listener") return undefined;
  if (token && TOKEN_SHAPE.test(token)) {
    const own = await listenersRepo.findByTokenHash(db, playlist.id, hashToken(token));
    if (own) return own;
  }
  return invite?.listenerId
    ? listenersRepo.findById(db, playlist.id, invite.listenerId)
    : undefined;
}

async function loadView(
  slug: string,
  now: Date,
  listenerToken: string | null | undefined,
  who: ListenerWho,
) {
  const found = await findRaw(slug);
  if (!("playlist" in found)) return found;
  const { playlist } = found;
  // O portão vem antes de qualquer view (e antes da pausa): sem acesso nem o título sai.
  const access = await listenerAccess(db, playlist, who);
  if (!access.ok) {
    const owner = who.userId !== null && playlist.ownerUserId === who.userId;
    return { kind: "forbidden", previewPath: owner ? `/e/${playlist.id}/previa` : null } as const;
  }
  if (playlist.status === "paused") return toPausedView(playlist);

  const listener = await findListener(playlist, listenerToken, access.invite);
  const listenerStartedAt = listener ? listener.startedAt : null;
  const tracks = await tracksRepo.listByPlaylist(db, playlist.id);

  // Sem início, a view só devolve a tela "Começar": não há por que ler bilhetes e textos.
  const needsStart = playlist.calendarMode === "per_listener" && !listenerStartedAt;
  const trackIds = needsStart ? [] : tracks.map((track) => track.id);
  const [notes, textRows] = await Promise.all([
    notesRepo.getMany(db, trackIds),
    textsRepo.getMany(db, trackIds),
  ]);
  const texts = new Map<string, TrackText[]>();
  for (const row of textRows) {
    texts.set(row.trackId, [...(texts.get(row.trackId) ?? []), row]);
  }

  const view = toListenerView({
    playlist,
    tracks,
    notes,
    texts,
    listenerStartedAt,
    now,
    repliesBlocked: env().REPLIES_DISABLED,
  });
  return { kind: "loaded" as const, view, playlist, listenerStartedAt, tracks, notes };
}

export async function getListenerPage(
  slug: string,
  now: Date,
  listenerToken?: string | null,
  who: ListenerWho = ANONYMOUS,
): Promise<ListenerPageResult> {
  const loaded = await loadView(slug, now, listenerToken, who);
  return loaded.kind === "loaded" ? loaded.view : loaded;
}

/**
 * O que as meta tags e a imagem de compartilhamento podem saber (12 · 7.1, item 3). Uma playlist **só para convidados**
 * nunca entrega nada, nem para quem tem acesso: o robô da prévia não leva cookie, e um link encaminhado não deve mostrar
 * o título. Por isso esta função nem recebe `who`. As demais saem da mesma página pública, sem cookie.
 */
export type SharePreview = ListenerPageResult | { kind: "invite-only" };

export async function getSharePreview(slug: string, now: Date): Promise<SharePreview> {
  const found = await findRaw(slug);
  if ("playlist" in found && found.playlist.audience === "invite") return { kind: "invite-only" };
  return getListenerPage(slug, now);
}

export async function getNoteState(
  slug: string,
  position: number,
  now: Date,
  listenerToken?: string | null,
  who: ListenerWho = ANONYMOUS,
): Promise<NoteStateResult> {
  const loaded = await loadView(slug, now, listenerToken, who);
  if (loaded.kind !== "loaded") {
    // Pausada: a nota, como o resto, é 404 (só a página fala da pausa). Sem acesso, 403 sem nada da playlist.
    if (loaded.kind === "paused") return { kind: "not-found" };
    if (loaded.kind === "forbidden") return { kind: "forbidden" };
    return loaded;
  }
  const { view, playlist, listenerStartedAt, tracks, notes } = loaded;

  // Modo presente sem início: não há faixa nenhuma para consultar.
  if (view.kind !== "ready") return { kind: "not-found" };
  const track = view.tracks.find((candidate) => candidate.position === position);
  if (!track) return { kind: "not-found" };

  const opensAt = revealStartAt(
    calendarConfigOf(playlist),
    position,
    listenerStartedAt ?? undefined,
  );
  if (track.phase === "locked") {
    return { kind: "ok", state: { phase: "locked", revealStartAt: opensAt.toISOString() } };
  }
  if (track.phase === "revealing") {
    return { kind: "ok", state: { phase: "revealing", reveal: track.reveal } };
  }
  // Liberada: a página recarrega e recebe a faixa pela view. Este endpoint não devolve a música, só o
  // bilhete na ordem certa (o mesmo texto que a faixa liberada já traz), para o cartão assentar.
  const row = tracks.slice().sort((a, b) => a.position - b.position)[position - 1];
  const reveal = releasedReveal(
    row ? notes.get(row.id) : undefined,
    opensAt,
    new Date(track.releaseAt),
    now,
  );
  return { kind: "ok", state: reveal ? { phase: "released", reveal } : { phase: "released" } };
}

/**
 * Modo presente: cria o ouvinte e devolve o token para a rota gravar no cookie.
 * Quem já tem um cookie válido não ganha outro ouvinte.
 */
export async function startListener(
  slug: string,
  now: Date,
  existingToken?: string | null,
  who: ListenerWho = ANONYMOUS,
): Promise<StartResult> {
  const loaded = await loadPlaylist(slug, who);
  if (!("playlist" in loaded)) return loaded;
  const { playlist, invite } = loaded;

  if (playlist.calendarMode !== "per_listener") return { kind: "not-per-listener" };
  if (await findListener(playlist, existingToken, invite)) return { kind: "already-started" };

  const token = newToken();
  const startedListener = { playlistId: playlist.id, tokenHash: hashToken(token), startedAt: now };
  if (!invite) {
    await listenersRepo.insert(db, startedListener);
    return { kind: "started", token };
  }

  // Com convite, o ouvinte fica no convite (`invites.listenerId`) para a conta seguir em outro aparelho. Dois aparelhos
  // começando ao mesmo tempo passam um de cada vez, pela trava no convite: o segundo vê o ouvinte do primeiro e não
  // cria outro.
  return db.transaction(async (tx): Promise<StartResult> => {
    const current = await invitesRepo.lockInPlaylist(tx, playlist.id, invite.id);
    // Revogado entre o portão e a trava: o convite já não dá acesso.
    if (current?.status !== "claimed") return { kind: "forbidden" };
    if (current.listenerId) return { kind: "already-started" };
    const created = await listenersRepo.insert(tx, startedListener);
    await invitesRepo.update(tx, current.id, { listenerId: created.id, updatedAt: now });
    return { kind: "started", token };
  });
}
