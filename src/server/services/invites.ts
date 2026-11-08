import { MAX_INVITES } from "../../core/limits";
import { db } from "../db/client";
import type { Invite, Playlist } from "../db/schema";
import { limit, locked, notFound, validation } from "../http/errors";
import type { EditorKey } from "../http/editor-key";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import type { Executor } from "../repos/executor";
import * as playlistsRepo from "../repos/playlists";
import * as pushRepo from "../repos/push";
import { hashToken, isToken, newToken, safeEqual } from "../security/tokens";
import type { EditorView } from "../views/editor";
import { assertNotRemoved, lockPlaylist, readView } from "./editor";

// Convites de uma playlist só para convidados (M9, T128; 12 · seções 8.7, 8.8 e 11.6). Quem cria gera, nomeia, revoga e
// reabre; quem recebe abre **uma vez**, e só pelo `POST` (D9): o `GET` da página de um convite nunca gasta nada.

/** O formato de `newToken()`: um código fora dele nem vai ao banco. */
const CODE_SHAPE = /^[0-9a-zA-Z]{24}$/;

// --- Quem cria ---

/**
 * Gera convites: ou um por nome (`labels`, os vazios saem) ou `count` sem nome. Até `MAX_INVITES` por playlist, de
 * qualquer estado (R26-8). Um rascunho também gera (o convite só abre depois de publicar). Removida: 410.
 */
export async function generateInvites(
  key: EditorKey,
  input: { labels: readonly string[] } | { count: number },
  now: Date,
): Promise<EditorView> {
  const labels =
    "labels" in input
      ? input.labels.map((label) => label.trim()).filter((label) => label !== "")
      : Array.from({ length: input.count }, () => "");
  if (labels.length === 0) throw validation("error.inviteLabels");

  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const existing = await invitesRepo.countByPlaylist(tx, playlist.id);
    if (existing + labels.length > MAX_INVITES)
      throw limit("error.inviteLimit", { max: MAX_INVITES });
    // Cada convite do lote ganha um milissegundo a mais: a lista do editor segue a ordem em que os nomes foram escritos
    // (um `INSERT` só dá o mesmo `created_at` a todos, e o desempate pelo id é aleatório).
    await invitesRepo.insertMany(
      tx,
      labels.map((label, index) => ({
        playlistId: playlist.id,
        code: newToken(),
        label,
        createdAt: new Date(now.getTime() + index),
      })),
    );
    return readView(tx, playlist, now, key);
  });
}

/** Muda o "para quem" de um convite desta playlist (o de outra, ou que não existe, é 404). */
export async function updateInviteLabel(
  key: EditorKey,
  inviteId: string,
  label: string,
  now: Date,
): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const invite = await invitesRepo.lockInPlaylist(tx, playlist.id, inviteId);
    if (!invite) throw notFound();
    await invitesRepo.update(tx, invite.id, { label: label.trim(), updatedAt: now });
    return readView(tx, playlist, now, key);
  });
}

/**
 * Revoga: o convite deixa de valer, para quem ainda não abriu e para quem já abriu (que perde o acesso e os avisos, e o
 * convite solta o ouvinte do modo presente). Revogar de novo não faz nada.
 */
export async function revokeInvite(
  key: EditorKey,
  inviteId: string,
  now: Date,
): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const invite = await invitesRepo.lockInPlaylist(tx, playlist.id, inviteId);
    if (!invite) throw notFound();
    if (invite.status !== "revoked") {
      await invitesRepo.update(tx, invite.id, {
        status: "revoked",
        listenerId: null,
        updatedAt: now,
      });
      await pushRepo.removeByInvite(tx, invite.id);
    }
    return readView(tx, playlist, now, key);
  });
}

/**
 * Reabre um convite **já aberto** (R26-9): volta a pendente, esquecendo quem o abriu, e quem o tinha perde o acesso e os
 * avisos. Serve para quem abriu por engano o de outra pessoa, ou trocou de aparelho sem conta. Só de `claimed` (409).
 */
export async function reopenInvite(
  key: EditorKey,
  inviteId: string,
  now: Date,
): Promise<EditorView> {
  return db.transaction(async (tx) => {
    const playlist = await lockPlaylist(tx, key);
    assertNotRemoved(playlist);
    const invite = await invitesRepo.lockInPlaylist(tx, playlist.id, inviteId);
    if (!invite) throw notFound();
    if (invite.status !== "claimed") throw locked("error.cannotReopen");
    await invitesRepo.update(tx, invite.id, {
      status: "pending",
      claimedAt: null,
      claimedUserId: null,
      claimTokenHash: null,
      listenerId: null,
      updatedAt: now,
    });
    await pushRepo.removeByInvite(tx, invite.id);
    return readView(tx, playlist, now, key);
  });
}

// --- Quem recebe ---

/**
 * Quem abre o convite: a conta da sessão e **todos** os tokens de aparelho dos cookies `sereno_i_*` do pedido. Para o
 * modo presente (D-029), `listenerTokenFor(slug)` devolve o cookie `sereno_l_<slug>` do aparelho; o resgate só sabe o
 * `slug` depois de carregar o convite, por isso é uma função e não um valor.
 */
export type ClaimWho = {
  userId: string | null;
  claimTokens: readonly string[];
  listenerTokenFor?: ((slug: string) => string | undefined) | undefined;
};

/** O convite já é de quem pede: da conta, ou de um dos aparelhos (cookies) que ela traz. */
function isMine(invite: Invite, who: ClaimWho): boolean {
  if (who.userId !== null && invite.claimedUserId === who.userId) return true;
  const stored = invite.claimTokenHash;
  if (stored === null) return false;
  return who.claimTokens.some((token) => safeEqual(hashToken(token), stored));
}

export type ClaimResult =
  | { kind: "ok"; slug: string; claimToken: string | null }
  | { kind: "used" }
  | { kind: "not-published" }
  | { kind: "not-found" };

/**
 * Abre o convite **uma vez**, para a conta (se há sessão) e para este aparelho (o token novo vai no cookie; no banco só
 * o hash). O mesmo aparelho ou a mesma conta abrindo de novo recebe `ok` sem token novo; outra pessoa, `used`. Quem já
 * tem acesso à playlist por **outro** convite recebe `ok` sem token e **sem gastar** este (D-028). No modo presente, o
 * convite gasto herda o ouvinte que o aparelho já tinha (D-029). Código
 * fora do formato, inexistente, revogado ou de playlist removida: `not-found`, sem dizer qual. A trava na linha do
 * convite faz dois pedidos ao mesmo tempo passarem um de cada vez.
 */
export async function claimInvite(code: string, who: ClaimWho, now: Date): Promise<ClaimResult> {
  if (!CODE_SHAPE.test(code)) return { kind: "not-found" };
  return db.transaction(async (tx) => {
    // Antes da trava do convite: um olhar sem trava só para saber de qual playlist ele é, e a fila por playlist (D-032).
    const peek = await invitesRepo.findByCode(tx, code);
    if (!peek) return { kind: "not-found" };
    await invitesRepo.lockClaimsOf(tx, peek.playlistId);
    const invite = await invitesRepo.lockByCode(tx, code);
    if (!invite || invite.status === "revoked") return { kind: "not-found" };
    const playlist = await playlistsRepo.findById(tx, invite.playlistId);
    if (!playlist || playlist.status === "removed") return { kind: "not-found" };
    if (playlist.status === "draft") return { kind: "not-published" };

    if (invite.status === "claimed") {
      return isMine(invite, who)
        ? { kind: "ok", slug: playlist.slug, claimToken: null }
        : { kind: "used" };
    }

    // D-028: quem já tem acesso a esta playlist por outro convite (a conta, ou um dos cookies deste aparelho) não gasta
    // este: ele continua pendente, para outra pessoa. Quem abriria um segundo convite à toa é a mesma pessoa que recebeu
    // dois links, ou quem criou e testa os próprios convites no mesmo navegador.
    const already = await invitesRepo.findClaimedForAny(tx, playlist.id, {
      userId: who.userId,
      claimTokenHashes: who.claimTokens.filter(isToken).map(hashToken),
    });
    if (already) return { kind: "ok", slug: playlist.slug, claimToken: null };

    const claimToken = newToken();
    const listenerId = await deviceListenerFor(
      tx,
      playlist,
      invite,
      who.listenerTokenFor?.(playlist.slug),
    );
    await invitesRepo.update(tx, invite.id, {
      status: "claimed",
      claimedAt: now,
      claimedUserId: who.userId,
      claimTokenHash: hashToken(claimToken),
      ...(listenerId ? { listenerId } : {}),
      updatedAt: now,
    });
    return { kind: "ok", slug: playlist.slug, claimToken };
  });
}

/**
 * D-029, o modo presente: quem já tinha começado a playlist **antes** de o convite existir (ela era aberta, ou o link foi
 * aberto antes) tem um ouvinte no cookie `sereno_l_<slug>` deste aparelho, e o convite que ele abre agora herda esse
 * ouvinte, para a conta ver o mesmo dia em outro aparelho em vez de recomeçar. Só vale se a playlist é do modo presente,
 * se o convite ainda não tem ouvinte, se o token é de um ouvinte **desta** playlist e se nenhum outro convite já o usa.
 */
async function deviceListenerFor(
  x: Executor,
  playlist: Playlist,
  invite: Invite,
  token: string | undefined,
): Promise<string | null> {
  if (playlist.calendarMode !== "per_listener" || invite.listenerId) return null;
  if (token === undefined || !isToken(token)) return null;
  const listener = await listenersRepo.findByTokenHash(x, playlist.id, hashToken(token));
  if (!listener) return null;
  if (await invitesRepo.findByListener(x, playlist.id, listener.id)) return null;
  return listener.id;
}

/**
 * O que a página `/c/<código>` mostra (12 · 8.8). **Só lê**: nunca gasta o convite (D9), porque o WhatsApp, o Telegram e os
 * antivírus abrem links sozinhos para montar a prévia. Do convite pendente a página leva só o título e o nome de quem
 * criou (é o convite), nunca uma faixa.
 */
export type InvitePage =
  | { kind: "invalid" }
  | { kind: "not-published" }
  | { kind: "pending"; title: string; from: string | null }
  | { kind: "mine"; slug: string }
  | { kind: "used" };

export async function inspectInvite(code: string, who: ClaimWho): Promise<InvitePage> {
  if (!CODE_SHAPE.test(code)) return { kind: "invalid" };
  const invite = await invitesRepo.findByCode(db, code);
  if (!invite || invite.status === "revoked") return { kind: "invalid" };
  const playlist: Playlist | undefined = await playlistsRepo.findById(db, invite.playlistId);
  if (!playlist || playlist.status === "removed") return { kind: "invalid" };
  if (playlist.status === "draft") return { kind: "not-published" };
  if (invite.status === "claimed") {
    return isMine(invite, who) ? { kind: "mine", slug: playlist.slug } : { kind: "used" };
  }
  return { kind: "pending", title: playlist.title, from: playlist.creatorName };
}
