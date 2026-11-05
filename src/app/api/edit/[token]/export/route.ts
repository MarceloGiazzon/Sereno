import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { NO_STORE } from "@/server/http/respond";
import { exportPlaylist } from "@/server/services/export";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * A playlist em JSON para baixar (T72), no formato do `pnpm seed:json`. Um GET sem efeito, então não
 * precisa conferir a origem; o token na URL é o mesmo de `/e/<token>`, e a resposta não o repete.
 */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { token } = await params;
  const key = await editorKeyFrom(token, request.headers, getNow(request.headers));
  const { slug, file } = await exportPlaylist(key);
  return new Response(`${JSON.stringify(file, null, 2)}\n`, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="sereno-${slug}.json"`,
      "Cache-Control": NO_STORE,
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
});
