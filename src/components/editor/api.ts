import type { EditorView } from "@/server/views/editor";

/** Resultado de um pedido ao editor: a `EditorView` nova, ou o erro no formato único de 05-api.md. */
export type EditorResult =
  { ok: true; view: EditorView } | { ok: false; status: number; code: string; message: string };

/** Resultado de um pedido que responde sem corpo (apagar a playlist: 204). */
export type EmptyResult =
  { ok: true } | { ok: false; status: number; code: string; message: string };

/** Falha de rede (sem resposta): `status` 0. É a única que vale tentar de novo sem mudar o pedido. */
export const NETWORK = "NETWORK";

async function call(
  doFetch: typeof fetch,
  url: string,
  method: string,
  body?: unknown,
): Promise<EditorResult> {
  let response: Response;
  try {
    response = await doFetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, code: NETWORK, message: "" };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined; // corpo vazio ou que não é JSON (um 502 de proxy, por exemplo)
  }

  if (response.ok) {
    if (typeof data === "object" && data !== null && "playlist" in data && "tracks" in data) {
      return { ok: true, view: data as EditorView };
    }
    return { ok: false, status: response.status, code: "INTERNAL", message: "" };
  }
  return failure(response.status, data);
}

/** A falha no formato único de 05-api.md; o que não for esse formato vira `INTERNAL`. */
function failure(
  status: number,
  data: unknown,
): { ok: false; status: number; code: string; message: string } {
  const error = (data as { error?: { code?: unknown; message?: unknown } } | undefined)?.error;
  return {
    ok: false,
    status,
    code: typeof error?.code === "string" ? error.code : "INTERNAL",
    message: typeof error?.message === "string" ? error.message : "",
  };
}

/** Como `call`, para a rota que responde 204 e não devolve a `EditorView`. */
async function callEmpty(doFetch: typeof fetch, url: string, method: string): Promise<EmptyResult> {
  let response: Response;
  try {
    response = await doFetch(url, { method });
  } catch {
    return { ok: false, status: 0, code: NETWORK, message: "" };
  }
  if (response.ok) return { ok: true };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = undefined;
  }
  return failure(response.status, data);
}

/** As rotas do editor (05-api.md) para um token. Todas devolvem a `EditorView` inteira. */
export function editorApi(token: string, doFetch: typeof fetch = fetch) {
  const base = `/api/edit/${encodeURIComponent(token)}`;
  const track = (id: string) => `${base}/tracks/${encodeURIComponent(id)}`;
  return {
    get: () => call(doFetch, base, "GET"),
    patchPlaylist: (patch: Record<string, unknown>) => call(doFetch, base, "PATCH", patch),
    addTrack: (body: { url: string; altUrl?: string }) =>
      call(doFetch, `${base}/tracks`, "POST", body),
    patchTrack: (id: string, patch: Record<string, unknown>) =>
      call(doFetch, track(id), "PATCH", patch),
    deleteTrack: (id: string) => call(doFetch, track(id), "DELETE"),
    reorder: (trackIds: string[]) => call(doFetch, `${base}/tracks/order`, "PUT", { trackIds }),
    publish: () => call(doFetch, `${base}/publish`, "POST"),
    /** Apaga a playlist e tudo que é dela (204). */
    deletePlaylist: () => callEmpty(doFetch, base, "DELETE"),
  };
}

export type EditorApi = ReturnType<typeof editorApi>;
