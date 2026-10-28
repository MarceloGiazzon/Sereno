import { env } from "../env";
import { safeEqual } from "./tokens";

/**
 * Sem `CREATOR_INVITE_CODE` configurado, qualquer um pode criar playlists.
 * Com ele, só quem mandar o código exato.
 */
export function checkInvite(code?: string): boolean {
  const expected = env().CREATOR_INVITE_CODE;
  if (!expected) return true;
  return safeEqual(code ?? "", expected);
}
