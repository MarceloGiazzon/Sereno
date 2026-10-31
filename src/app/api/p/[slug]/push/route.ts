import { getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { gone, handle, notFound, rateLimited, validation } from "@/server/http/errors";
import { clientIp } from "@/server/http/ip";
import {
  isSlug,
  json,
  noContent,
  readJson,
  readListenerToken,
  rejectCrossSite,
} from "@/server/http/respond";
import { wakeAfterChange } from "@/server/jobs/wake";
import { createRateLimiter } from "@/server/security/rate-limit";
import { pushSubscriptionBody, pushUnsubscribeBody } from "@/server/security/push-endpoint";
import { subscribe, unsubscribe } from "@/server/services/push";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

// 20 por hora por IP (05-api.md). Em memória: com várias réplicas, o limite é por réplica.
const limiter = createRateLimiter({ limit: 20, windowMs: 60 * 60 * 1000 });

/** Assina os avisos de liberação deste aparelho. */
export const POST = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  rejectCrossSite(request);

  const verdict = limiter.check(clientIp(request.headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);

  if (!isSlug(slug)) throw notFound();
  const input = await readJson(request, pushSubscriptionBody);

  const result = await subscribe(
    slug,
    input,
    getNow(request.headers),
    readListenerToken(request.headers, slug),
    getLocale(request.headers),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  if (result.kind === "needs-start") {
    throw validation("Comece a playlist antes de ativar os avisos.");
  }
  await wakeAfterChange(); // quem acabou de assinar pode ter a próxima faixa antes de todos
  return json({ ok: true }, { status: 201 });
});

/** Cancela os avisos deste aparelho. */
export const DELETE = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;
  rejectCrossSite(request);
  if (!isSlug(slug)) throw notFound();
  const { endpoint } = await readJson(request, pushUnsubscribeBody);

  const result = await unsubscribe(slug, endpoint);
  if (result.kind === "not-found") throw notFound();
  return noContent();
});
