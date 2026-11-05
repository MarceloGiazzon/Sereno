import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { attachPlaylist } from "@/server/services/editor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * “Guardar na minha conta”: dá a playlist, aberta pelo link de edição, à conta da sessão (só se ainda não tem dono).
 * Sem sessão, 401; uma playlist que já é de outra conta, 409. Saída: `EditorView`.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const now = getNow(request.headers);
  const key = await editorKeyFrom(token, request.headers, now);
  return json(await attachPlaylist(key, now));
});
