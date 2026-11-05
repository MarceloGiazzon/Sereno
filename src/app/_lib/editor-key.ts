import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { getNow } from "@/server/clock";
import { resolveEditorKey, type EditorKey } from "@/server/http/editor-key";
import { HttpError } from "@/server/http/errors";
import { SESSION_COOKIE } from "@/server/http/respond";

/**
 * A chave de edição de uma página `/e/<chave>`: o token do link, ou o id da playlist com a sessão do dono. Qualquer outra
 * coisa (um token de forma errada, um id sem a sessão de quem é dono) vira o `notFound()` do Next, igual a um token errado.
 * Só para Server Components.
 */
export async function editorKeyFromCookies(segment: string): Promise<EditorKey> {
  const sessionToken = (await cookies()).get(SESSION_COOKIE)?.value;
  try {
    return await resolveEditorKey(segment, sessionToken, getNow(await headers()));
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
}
