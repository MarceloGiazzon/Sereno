import type { z } from "zod";
import { env } from "../env";
import { isToken } from "../security/tokens";
import { forbidden, validation } from "./errors";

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

/** 204: o corpo vazio também não pode ser guardado. */
export function noContent(): Response {
  return new Response(null, { status: 204, headers: { "Cache-Control": NO_STORE } });
}

// --- Corpo dos pedidos do criador ---

/**
 * O maior corpo legítimo é um PATCH com letra, tradução e cifra (3 × 10.000 caracteres, até 4 bytes
 * cada em UTF-8) mais o bilhete: cerca de 125 KB. Acima disso é lixo ou abuso.
 */
export const MAX_BODY_BYTES = 256 * 1024;

/**
 * O arquivo de uma playlist importada (T73). Sessenta faixas com letra, tradução e cifra cheias
 * passam de 1 MB; 4 MB fica abaixo do teto de 4,5 MB do corpo de uma função na Vercel.
 */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

const tooBig = () => validation("error.tooBig");

async function readText(request: Request, maxBytes: number): Promise<string> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooBig();
  if (!request.body) return "";

  // O cabeçalho pode faltar ou mentir: o que vale é quanto chegou de fato.
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooBig();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Lê o corpo como JSON e o valida com o esquema. Corpo vazio vale como `{}` (um `curl -X POST`
 * sem `-d` cria um rascunho); JSON quebrado é 400 `VALIDATION`, e o `ZodError` do esquema vira
 * 400 com `details` em `handle()`.
 */
export async function readJson<T>(
  request: Request,
  schema: z.ZodType<T>,
  maxBytes = MAX_BODY_BYTES,
): Promise<T> {
  const text = await readText(request, maxBytes);
  let raw: unknown = {};
  if (text.trim() !== "") {
    try {
      raw = JSON.parse(text);
    } catch {
      throw validation("error.badJson");
    }
  }
  return schema.parse(raw);
}

/** O maior corpo de uma rota de conta: senha, e-mail e nome somam bem menos de 1 KB. */
export const MAX_ACCOUNT_BODY_BYTES = 8 * 1024;

/**
 * Como `readJson`, mas só aceita `Content-Type: application/json`. Um formulário de outro site só consegue
 * mandar `text/plain` ou `x-www-form-urlencoded` sem o navegador pedir permissão antes; recusar esses tipos
 * fecha a porta do CSRF de login e de cadastro, além do `rejectCrossSite` e do `SameSite=Lax` (7.3).
 */
export async function readAccountJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) {
    throw validation("error.badJson");
  }
  return readJson(request, schema, MAX_ACCOUNT_BODY_BYTES);
}

/**
 * O navegador avisa quando o pedido nasce em outro site. O editor só fala com a própria origem;
 * um pedido de fora gastaria o limite por IP de quem visita a página alheia. `curl` e os testes
 * não mandam o cabeçalho e passam.
 */
export function rejectCrossSite(request: Request): void {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw forbidden();
}

// --- Cookie do ouvinte (modo presente) ---

const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const ONE_YEAR_SECONDS = 31_536_000;

/** Slug no formato que `makeSlug` gera. Qualquer outra coisa nem vai ao banco. */
export const isSlug = (slug: string) => SLUG_SHAPE.test(slug);

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Identificador no formato de um uuid. Qualquer outra coisa nem vai ao banco. */
export const isUuid = (id: string) => UUID_SHAPE.test(id);

export const listenerCookieName = (slug: string) => `sereno_l_${slug}`;

/** O valor do primeiro cookie com este nome, lido do cabeçalho `Cookie`. Vazio vale como ausente. */
function readCookie(headers: Headers, name: string): string | undefined {
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=") || undefined;
  }
  return undefined;
}

/** O token do ouvinte desta playlist, lido do cabeçalho `Cookie`. */
export function readListenerToken(headers: Headers, slug: string): string | undefined {
  if (!isSlug(slug)) return undefined;
  return readCookie(headers, listenerCookieName(slug));
}

// --- Cookies da conta (M9) ---

/** O cookie da sessão: `HttpOnly`, guarda o token; no banco, só o hash. */
export const SESSION_COOKIE = "sereno_session";

/** O token da sessão, só se tem a forma de um token (qualquer outra coisa nem vai ao banco). */
export function readSessionToken(headers: Headers): string | undefined {
  const value = readCookie(headers, SESSION_COOKIE);
  return value !== undefined && isToken(value) ? value : undefined;
}

const CLAIM_COOKIE_PREFIX = "sereno_i_";
/** Quantos cookies de convite um pedido pode trazer em conta (o resto é ignorado). */
export const MAX_CLAIM_COOKIES = 50;

/** O cookie do aparelho que abriu um convite desta playlist (o token do aparelho, T128). */
export const claimCookieName = (slug: string) => `${CLAIM_COOKIE_PREFIX}${slug}`;

/** O token do aparelho para esta playlist, só se tem a forma de um token. */
export function readClaimToken(headers: Headers, slug: string): string | undefined {
  if (!isSlug(slug)) return undefined;
  const value = readCookie(headers, claimCookieName(slug));
  return value !== undefined && isToken(value) ? value : undefined;
}

/**
 * Valor do `Set-Cookie` do aparelho que abriu um convite: o token fica só aqui (no banco, o hash). `HttpOnly`: a página
 * nunca o lê. `Secure` quando a instância é servida em https.
 */
export function claimCookie(slug: string, token: string): string {
  const secure = env().publicUrl.startsWith("https");
  return (
    `${claimCookieName(slug)}=${token}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax` +
    (secure ? "; Secure" : "")
  );
}

/**
 * Os tokens de aparelho de **todas** as playlists que este navegador abriu (cookies `sereno_i_*`), sem
 * repetir, só os que têm a forma de um token e no máximo `MAX_CLAIM_COOKIES`. Entram em `attachClaims`
 * quando uma sessão nasce (8.5).
 */
export function readAllClaimTokens(headers: Headers): string[] {
  const tokens = new Set<string>();
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (!key?.startsWith(CLAIM_COOKIE_PREFIX)) continue;
    const value = rest.join("=");
    if (!isToken(value)) continue;
    tokens.add(value);
    if (tokens.size >= MAX_CLAIM_COOKIES) break;
  }
  return [...tokens];
}

/** Valor do `Set-Cookie` do ouvinte. `Secure` quando a instância é servida em https. */
export function listenerCookie(slug: string, token: string): string {
  const secure = env().publicUrl.startsWith("https");
  return (
    `${listenerCookieName(slug)}=${token}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; HttpOnly; SameSite=Lax` +
    (secure ? "; Secure" : "")
  );
}
