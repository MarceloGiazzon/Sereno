import { getNow } from "@/server/clock";
import { gone, handle, notFound } from "@/server/http/errors";
import { isSlug, json, readListenerToken } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

/** A mesma `ListenerView` que a página usa (07-seguranca-anti-spoiler.md). */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  if (!isSlug(slug)) throw notFound();

  const result = await getListenerPage(
    slug,
    getNow(request.headers),
    readListenerToken(request.headers, slug),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  return json(result);
});
