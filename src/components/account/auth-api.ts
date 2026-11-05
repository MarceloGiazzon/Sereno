import { safeNextPath } from "@/core/auth";

// As chamadas das telas de conta ao servidor (12 · seção 9.2). Só JSON e `fetch`: nada de biblioteca. Um
// componente não importa do servidor, então os códigos de erro aparecem aqui como texto.

export type AuthResult =
  | { ok: true; status: number; data: Record<string, unknown> }
  | {
      ok: false;
      /** 0 quando nem chegou ao servidor (sem rede). */
      status: number;
      /** O `error.code` do servidor, `"NETWORK"` sem rede, ou `null` se a resposta não era a esperada. */
      code: string | null;
      /** O `error.message`, já na língua de quem pediu. */
      message: string | null;
    };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const postAuth = (path: string, body: unknown, doFetch: typeof fetch = fetch) =>
  requestJson("POST", path, body, doFetch);

/** Uma chamada JSON à API do próprio site. Sem corpo (um `DELETE` ou um `POST` sem dados), não manda `Content-Type`. */
export async function requestJson(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body: unknown,
  doFetch: typeof fetch = fetch,
): Promise<AuthResult> {
  let response: Response;
  try {
    response = await doFetch(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      credentials: "same-origin",
    });
  } catch {
    return { ok: false, status: 0, code: "NETWORK", message: null };
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // corpo que não é JSON (uma página de erro de um proxy, por exemplo)
  }
  if (response.ok) return { ok: true, status: response.status, data: isRecord(data) ? data : {} };
  const error = isRecord(data) && isRecord(data.error) ? data.error : {};
  return {
    ok: false,
    status: response.status,
    code: typeof error.code === "string" ? error.code : null,
    message: typeof error.message === "string" ? error.message : null,
  };
}

type Next = { next?: string };

export const signUp = (
  input: { email: string; password: string; displayName: string } & Next,
  doFetch?: typeof fetch,
) => postAuth("/api/auth/signup", input, doFetch);

export const logIn = (input: { email: string; password: string } & Next, doFetch?: typeof fetch) =>
  postAuth("/api/auth/login", input, doFetch);

export const resendVerification = (email: string, doFetch?: typeof fetch) =>
  postAuth("/api/auth/resend", { email }, doFetch);

export const verifyEmail = (input: { token: string } & Next, doFetch?: typeof fetch) =>
  postAuth("/api/auth/verify", input, doFetch);

export const forgotPassword = (email: string, doFetch?: typeof fetch) =>
  postAuth("/api/auth/forgot", { email }, doFetch);

export const resetPassword = (input: { token: string; password: string }, doFetch?: typeof fetch) =>
  postAuth("/api/auth/reset", input, doFetch);

/** Para onde seguir depois de entrar: o `next` que o servidor devolveu, só se for um caminho deste site. */
export function destination(result: AuthResult & { ok: true }, fallback = "/conta"): string {
  return safeNextPath(result.data.next, fallback);
}

/** A mensagem de um erro do servidor: o texto dele (já na língua certa); sem rede ou sem texto, o nosso. */
export function errorText(
  result: AuthResult & { ok: false },
  labels: { network: string; generic: string },
): string {
  if (result.code === "NETWORK") return labels.network;
  return result.message ?? labels.generic;
}
