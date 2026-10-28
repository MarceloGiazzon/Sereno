import { env } from "../env";

/** Nunca `public`: nenhuma CDN guarda estado de edição nem de ouvinte (05-api.md). */
export const NO_STORE = "private, no-store";

const MAX_AGE_MIN = 1;
const MAX_AGE_MAX = 300;

/**
 * `private, max-age=N` até o instante dado, com N entre 1 e 300 segundos. O estado de um
 * bilhete em revelação só muda em `nextChangeAt`, então o navegador pode guardar a resposta
 * até lá. Sem instante (ou com um instante inválido), sem cache. Nunca `public`.
 */
export function cacheUntil(untilIso: string | null | undefined, now: Date): string {
  if (!untilIso) return NO_STORE;
  const seconds = Math.ceil((Date.parse(untilIso) - now.getTime()) / 1000);
  if (!Number.isFinite(seconds)) return NO_STORE;
  return `private, max-age=${Math.min(MAX_AGE_MAX, Math.max(MAX_AGE_MIN, seconds))}`;
}

export interface JsonInit {
  status?: number;
  /** Padrão: `private, no-store`. */
  cacheControl?: string;
  headers?: Record<string, string>;
}

export function json(data: unknown, init: JsonInit = {}): Response {
  return Response.json(data, {
    status: init.status ?? 200,
    headers: { "Cache-Control": init.cacheControl ?? NO_STORE, ...init.headers },
  });
}

// --- Cookie do ouvinte (modo presente) ---

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const ONE_YEAR_SECONDS = 31_536_000;

/** Slug no formato que `makeSlug` gera. Qualquer outra coisa nem vai ao banco. */
export const isSlug = (slug: string) => SLUG_SHAPE.test(slug);

export const listenerCookieName = (slug: string) => `sereno_l_${slug}`;

/** O token do ouvinte desta playlist, lido do cabeçalho `Cookie`. */
export function readListenerToken(headers: Headers, slug: string): string | undefined {
  if (!isSlug(slug)) return undefined;
  const name = listenerCookieName(slug);
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || undefined;
  }
  return undefined;
}

/** Valor do `Set-Cookie` do ouvinte. `Secure` quando a instância é servida em https. */
export function listenerCookie(slug: string, token: string): string {
  const secure = env().publicUrl.startsWith("https");
  return (
    `${listenerCookieName(slug)}=${token}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax` +
    (secure ? "; Secure" : "")
  );
}
