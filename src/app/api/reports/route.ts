import { gone, handle, notFound, rateLimited } from "@/server/http/errors";
import { clientIp } from "@/server/http/ip";
import { isSlug, json, readJson, rejectCrossSite } from "@/server/http/respond";
import { reportBody } from "@/server/http/schemas";
import { createRateLimiter } from "@/server/security/rate-limit";
import { createReport } from "@/server/services/reports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 5 por hora por IP (05-api.md). Em memória: com várias réplicas, o limite é por réplica.
const limiter = createRateLimiter({ limit: 5, windowMs: 60 * 60 * 1000 });

/** Denuncia uma playlist publicada com um motivo (e, se quiser, até 500 caracteres de detalhes). */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);

  const verdict = limiter.check(clientIp(request.headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);

  const input = await readJson(request, reportBody);
  if (!isSlug(input.slug)) throw notFound();

  const result = await createReport(input.slug, input);
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  return json({ ok: true }, { status: 201 });
});
