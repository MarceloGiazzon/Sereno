import { getNow } from "@/server/clock";
import { gone, handle, notFound } from "@/server/http/errors";
import { cacheUntil, isSlug, json, NO_STORE, readListenerToken } from "@/server/http/respond";
import { getNoteState } from "@/server/services/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string; position: string }> };

/**
 * O próximo estado do bilhete. Nunca devolve dados da música; a ordem certa do bilhete só sai depois
 * da liberação, decidida pelo servidor (o mesmo texto que a página da faixa liberada já mostra).
 */
export const GET = handle(async (request: Request, { params }: Context) => {
  const { slug, position: rawPosition } = await params;
  if (!isSlug(slug) || !/^\d{1,3}$/.test(rawPosition)) throw notFound();

  const now = getNow(request.headers);
  const result = await getNoteState(
    slug,
    Number(rawPosition),
    now,
    readListenerToken(request.headers, slug),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();

  return json(result.state, {
    // Em revelação o estado só muda em nextChangeAt; nos demais casos, sem cache.
    cacheControl:
      result.state.phase === "revealing"
        ? cacheUntil(result.state.reveal?.nextChangeAt, now)
        : NO_STORE,
    // A resposta depende do cookie do ouvinte (modo presente).
    headers: { Vary: "Cookie" },
  });
});
