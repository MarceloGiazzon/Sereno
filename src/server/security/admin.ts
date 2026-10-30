import { env } from "../env";
import { safeEqual } from "./tokens";

/** A moderação só existe com `ADMIN_TOKEN` (de pelo menos 24 caracteres, ver `env.ts`). */
export const adminEnabled = (): boolean => env().ADMIN_TOKEN !== undefined;

/** Comparação em tempo constante. Sem `ADMIN_TOKEN` configurado, nada passa. */
export function checkAdminToken(token: unknown): boolean {
  const expected = env().ADMIN_TOKEN;
  if (!expected || typeof token !== "string" || token === "") return false;
  return safeEqual(token, expected);
}

/** O token de `Authorization: Bearer <token>`, se houver. */
export function bearerToken(headers: Headers): string | undefined {
  return /^Bearer (.+)$/.exec(headers.get("authorization") ?? "")?.[1];
}
