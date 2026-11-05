import type { Invite, Playlist } from "../db/schema";
import type { Executor } from "../repos/executor";
import * as invitesRepo from "../repos/invites";
import { hashToken, isToken } from "../security/tokens";

// O portão do ouvinte (12 · seções 7.1, 8.6 e 11.7): decide se quem pede pode ver uma playlist **só para convidados**.
// Todo serviço do ouvinte que não é a prévia do criador chama `listenerAccess` **depois** de tratar rascunho e removida e
// **antes** de montar qualquer view: sem acesso, nada da playlist (nem o título) chega a ninguém.

/**
 * Quem pede, como o servidor o conhece: a conta da sessão (resolvida na rota ou na página, `resolveSession`) e o token
 * do aparelho do cookie `sereno_i_<slug>`. Nenhum dos dois vem do corpo do pedido.
 */
export type ListenerWho = { userId: string | null; claimToken: string | null };

/**
 * Ninguém: sem conta e sem convite no aparelho. É o valor de quem **esquece** de passar `who`, e por isso fecha o
 * portão (uma playlist só para convidados nega) em vez de abri-lo.
 */
export const ANONYMOUS: ListenerWho = { userId: null, claimToken: null };

/** `invite` é o convite resgatado que deu o acesso, se houve um (o modo presente o segue, T131). */
export type Access = { ok: true; invite: Invite | null } | { ok: false };

/**
 * Pode ver a playlist? Uma playlist para quem tiver o link, sempre. Uma só para convidados, só quem tem um convite
 * **resgatado** (não pendente, não revogado) **desta** playlist, pela conta ou pelo aparelho. O token do aparelho
 * com a forma errada nem vai ao banco.
 */
export async function listenerAccess(
  x: Executor,
  playlist: Pick<Playlist, "id" | "audience">,
  who: ListenerWho,
): Promise<Access> {
  const claimTokenHash =
    who.claimToken !== null && isToken(who.claimToken) ? hashToken(who.claimToken) : null;
  const invite = await invitesRepo.findClaimedFor(x, playlist.id, {
    userId: who.userId,
    claimTokenHash,
  });
  if (playlist.audience === "invite" && !invite) return { ok: false };
  return { ok: true, invite: invite ?? null };
}
