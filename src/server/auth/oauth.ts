import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { env } from "../env";

// Entrar com Google ou Facebook (ADR 0005; 12 · seções 8.4 e 11.4): OAuth 2.0 com PKCE escrito à mão, sem biblioteca
// de auth. Toda chamada de rede tem prazo e não segue redirecionamento; toda resposta é validada com Zod.

export type ProviderId = "google" | "facebook";

/** O que o provedor diz da pessoa, já limpo. */
export type OAuthProfile = {
  /** O `sub` do Google ou o `id` do Facebook. Nunca o e-mail. */
  providerUserId: string;
  /** Já normalizado, ou `null`. */
  email: string | null;
  /** O provedor garante que o e-mail é da pessoa. Facebook: sempre `false` (R26-1). */
  emailVerified: boolean;
  name: string;
};

export type Provider = {
  id: ProviderId;
  authorizeUrl(input: { state: string; challenge: string; redirectUri: string }): string;
  /** Troca o `code` por um token de acesso. */
  exchange(input: { code: string; verifier: string; redirectUri: string }): Promise<string>;
  profile(accessToken: string): Promise<OAuthProfile>;
};

/** O provedor não respondeu, respondeu com erro ou respondeu algo que não é o esperado. */
export class OAuthError extends Error {
  constructor(message = "provider") {
    super(message);
    this.name = "OAuthError";
  }
}

/** PKCE (S256): o `verifier` fica só no cookie `HttpOnly`; o `challenge` vai ao provedor. */
export function newPkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge, state: randomBytes(16).toString("base64url") };
}

/** O endereço de volta que se cadastra no provedor: preso ao `PUBLIC_URL` (ver 14.1 e 14.2). */
export const redirectUri = (provider: ProviderId) =>
  `${env().publicUrl}/api/auth/${provider}/callback`;

const TIMEOUT_MS = 8000;

/**
 * Chama o provedor: prazo de 8 s, sem seguir redirecionamento (um provedor não tem por que redirecionar uma
 * chamada de API, e seguir abriria caminho para um SSRF), resposta fora de 2xx ou sem o formato esperado vira
 * `OAuthError`. O corpo do erro do provedor **não** entra na mensagem: pode trazer o código ou o token.
 */
export async function callProvider<T>(
  url: string,
  init: RequestInit,
  schema: z.ZodType<T>,
  doFetch: typeof fetch = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await doFetch(url, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    throw new OAuthError("network");
  }
  if (!response.ok) throw new OAuthError(`status ${response.status}`);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new OAuthError("not json");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new OAuthError("unexpected body");
  return parsed.data;
}

// --- O cookie da ida e volta ---

export const OAUTH_COOKIE = "sereno_oauth";
const OAUTH_MAX_AGE = 600;

const cookieSchema = z.object({
  state: z.string().min(16).max(64),
  verifier: z.string().min(32).max(128),
  provider: z.enum(["google", "facebook"]),
  mode: z.enum(["login", "link"]),
  next: z.string().max(300),
});
export type OAuthCookie = z.infer<typeof cookieSchema>;

const secure = () => (env().publicUrl.startsWith("https") ? "; Secure" : "");

/** O `Set-Cookie` que guarda `state`, `verifier`, o provedor, o modo e o `next` por 10 minutos. */
export function oauthCookie(value: OAuthCookie): string {
  const encoded = Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  return `${OAUTH_COOKIE}=${encoded}; Path=/api/auth; Max-Age=${OAUTH_MAX_AGE}; HttpOnly; SameSite=Lax${secure()}`;
}

/** O `Set-Cookie` que apaga o cookie (na volta, ele já cumpriu o papel). */
export function clearOauthCookie(): string {
  return `${OAUTH_COOKIE}=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Lax${secure()}`;
}

/** O cookie do pedido, ou `null` se falta, está adulterado ou não tem a forma esperada. */
export function readOauthCookie(headers: Headers): OAuthCookie | null {
  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key !== OAUTH_COOKIE) continue;
    try {
      const json: unknown = JSON.parse(Buffer.from(rest.join("="), "base64url").toString("utf8"));
      const parsed = cookieSchema.safeParse(json);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }
  return null;
}
