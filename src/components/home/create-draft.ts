import { EDIT_TOKEN_SHAPE } from "../editor/myPlaylistsStore";

export type CreateResult =
  | { kind: "created"; token: string }
  | { kind: "invite" } // 403 INVITE_REQUIRED: convite ausente ou errado
  | { kind: "limit" } // 429
  | { kind: "failed" };

type Input = { inviteCode?: string; timezone?: string };

async function post(body: Record<string, string>, doFetch: typeof fetch): Promise<Response | null> {
  try {
    return await doFetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return null; // sem rede
  }
}

async function errorCode(response: Response): Promise<string | undefined> {
  try {
    const data: unknown = await response.json();
    const error = (data as { error?: { code?: unknown } } | null)?.error;
    return typeof error?.code === "string" ? error.code : undefined;
  } catch {
    return undefined;
  }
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
    try {
      const data: unknown = await response.json();
      const token = (data as { editToken?: unknown } | null)?.editToken;
      if (typeof token === "string" && EDIT_TOKEN_SHAPE.test(token))
        return { kind: "created", token };
    } catch {
      // resposta que não é JSON
    }
    return { kind: "failed" };
  }
  if (response.status === 429) return { kind: "limit" };
  if (response.status === 403 && (await errorCode(response)) === "INVITE_REQUIRED") {
    return { kind: "invite" };
  }
  return { kind: "failed" };
}
