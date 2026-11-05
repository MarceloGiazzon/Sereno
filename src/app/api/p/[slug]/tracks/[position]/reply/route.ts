import { getNow } from "@/server/clock";
import { accessRequired, gone, handle, notFound, rateLimited } from "@/server/http/errors";
import { clientIp } from "@/server/http/ip";
import { listenerWhoFrom } from "@/server/http/listener-who";
import { isSlug, json, readJson, readListenerToken, rejectCrossSite } from "@/server/http/respond";
import { replyBody } from "@/server/http/schemas";
import { createRateLimiter } from "@/server/security/rate-limit";
import { createReply } from "@/server/services/replies";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string; position: string }> };

// 5 por hora por IP, como a denúncia (05-api.md). Em memória: com várias réplicas, o limite é por réplica.
const limiter = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

/**
 * Responde ao bilhete de uma faixa já liberada para quem ouve (T78). Só o texto: sem nome, sem conta.
 * Faixa fechada, em revelação ou inexistente e respostas desligadas dão o mesmo 404.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);

  const verdict = limiter.check(clientIp(request.headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);

  const { slug, position: rawPosition } = await params;
  if (!isSlug(slug) || !/^\d{1,3}$/.test(rawPosition)) throw notFound();
  const input = await readJson(request, replyBody);
  const now = getNow(request.headers);

  const result = await createReply(
    slug,
    Number(rawPosition),
    input,
    now,
    readListenerToken(request.headers, slug),
    await listenerWhoFrom(request.headers, slug, now),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  if (result.kind === "forbidden") throw accessRequired();
  return json({ ok: true }, { status: 201 });
});
