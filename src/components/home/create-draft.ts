import { EDIT_TOKEN_SHAPE } from "../editor/myPlaylistsStore";

export type CreateResult =
  | { kind: "created"; token: string }
  | { kind: "invite" } // 403 INVITE_REQUIRED: convite ausente ou errado
  | { kind: "limit" } // 429
  | { kind: "failed" };

/** O mesmo teto de `MAX_IMPORT_BYTES`, em `server/http/respond.ts` (um componente não importa do servidor). */
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

/** A importação (T73) tem mais duas saídas: o arquivo que não abre e o que o servidor recusou. */
export type ImportResult =
  | CreateResult
  | { kind: "unreadable" } // não é JSON
  | { kind: "tooBig" } // maior que o servidor aceita: nem sai do aparelho
  | { kind: "invalid"; message: string; fields: string[] }; // 400 com os lugares do problema

type Input = { inviteCode?: string; timezone?: string };

async function post(
  body: Record<string, unknown>,
  doFetch: typeof fetch,
  url = "/api/playlists",
): Promise<Response | null> {
  try {
    return await doFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return null; // sem rede
  }
}

type ErrorBody = { code?: unknown; message?: unknown; details?: { fields?: unknown } };

async function errorOf(response: Response): Promise<ErrorBody> {
  try {
    const data: unknown = await response.json();
    return (data as { error?: ErrorBody } | null)?.error ?? {};
  } catch {
    return {};
  }
}

async function errorCode(response: Response): Promise<string | undefined> {
  const { code } = await errorOf(response);
  return typeof code === "string" ? code : undefined;
}

/** O token que só existe na resposta 201; sem ele no formato esperado, conta como falha. */
async function tokenOf(response: Response): Promise<string | null> {
  try {
    const data: unknown = await response.json();
    const token = (data as { editToken?: unknown } | null)?.editToken;
    if (typeof token === "string" && EDIT_TOKEN_SHAPE.test(token)) return token;
  } catch {
    // resposta que não é JSON
  }
  return null;
}

/**
 * `POST /api/playlists`. O token de edição só existe nesta resposta, então uma resposta que não
 * traga um token no formato esperado conta como falha (e nunca se tenta de novo: criaria outro).
 * Um fuso que o servidor não conhece (400) é tentado mais uma vez sem o fuso, e o servidor usa o padrão.
 */
export async function createDraft(
  input: Input,
  doFetch: typeof fetch = fetch,
): Promise<CreateResult> {
  const body: Record<string, string> = {};
  if (input.inviteCode) body.inviteCode = input.inviteCode;
  if (input.timezone) body.timezone = input.timezone;

  let response = await post(body, doFetch);
  if (response?.status === 400 && body.timezone) {
    delete body.timezone;
    response = await post(body, doFetch);
  }
  if (!response) return { kind: "failed" };

  if (response.status === 201) {
    const token = await tokenOf(response);
    return token ? { kind: "created", token } : { kind: "failed" };
  }
  if (response.status === 429) return { kind: "limit" };
  if (response.status === 403 && (await errorCode(response)) === "INVITE_REQUIRED") {
    return { kind: "invite" };
  }
  return { kind: "failed" };
}

/**
 * `POST /api/playlists/import` com o texto do arquivo escolhido. O texto que não é JSON nem sai do
 * aparelho. Como em `createDraft`, uma resposta sem token conta como falha e nunca se tenta de novo.
 */
export async function importDraft(
  input: { inviteCode?: string; text: string },
  doFetch: typeof fetch = fetch,
): Promise<ImportResult> {
  if (new TextEncoder().encode(input.text).byteLength > MAX_IMPORT_BYTES) return { kind: "tooBig" };
  let file: unknown;
  try {
    file = JSON.parse(input.text);
  } catch {
    return { kind: "unreadable" };
  }
  const body: Record<string, unknown> = { file };
  if (input.inviteCode) body.inviteCode = input.inviteCode;

  const response = await post(body, doFetch, "/api/playlists/import");
  if (!response) return { kind: "failed" };
  if (response.status === 201) {
    const token = await tokenOf(response);
    return token ? { kind: "created", token } : { kind: "failed" };
  }
  if (response.status === 429) return { kind: "limit" };
  const error = await errorOf(response);
  if (response.status === 403 && error.code === "INVITE_REQUIRED") return { kind: "invite" };
  if (response.status === 400 && typeof error.message === "string" && error.message !== "") {
    const raw = error.details?.fields;
    const fields = Array.isArray(raw) ? raw.filter((f): f is string => typeof f === "string") : [];
    return { kind: "invalid", message: error.message, fields };
  }
  return { kind: "failed" };
}
