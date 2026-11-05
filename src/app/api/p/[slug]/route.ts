import { getNow } from "@/server/clock";
import { accessRequired, gone, handle, notFound } from "@/server/http/errors";
import { listenerWhoFrom } from "@/server/http/listener-who";
import { isSlug, json, readListenerToken } from "@/server/http/respond";
import { getListenerPage } from "@/server/services/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

/** A mesma `ListenerView` que a página usa (07-seguranca-anti-spoiler.md). */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  if (!isSlug(slug)) throw notFound();

  const now = getNow(request.headers);
  const result = await getListenerPage(
    slug,
    now,
    readListenerToken(request.headers, slug),
    await listenerWhoFrom(request.headers, slug, now),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  // Só para convidados, sem acesso: 403 sem nada da playlist (12 · 8.6).
  if (result.kind === "forbidden") throw accessRequired();
  // Pausada: a API não conta nada dela (a página mostra a mensagem); igual a rascunho.
  if (result.kind === "paused") throw notFound();
  return json(result);
});
