import { env } from "../env";
import { safeEqual } from "./tokens";

/**
 * O código é pedido quando está configurado e a instância já tem `CREATOR_INVITE_FREE_PLAYLISTS` playlists
 * (contando rascunhos e removidas). Com o limite em 0, é pedido sempre.
 */
export function inviteNeeded(existingPlaylists: number): boolean {
  const { CREATOR_INVITE_CODE: code, CREATOR_INVITE_FREE_PLAYLISTS: free } = env();
  if (!code) return false;
  return existingPlaylists >= free;
}

/**
 * Sem `CREATOR_INVITE_CODE` configurado, qualquer um pode criar playlists.
 * Com ele, só quem mandar o código exato (quando `inviteNeeded` diz que ele é pedido).
 */
export function checkInvite(code?: string): boolean {
  const expected = env().CREATOR_INVITE_CODE;
  if (!expected) return true;
  return safeEqual(code ?? "", expected);
}
