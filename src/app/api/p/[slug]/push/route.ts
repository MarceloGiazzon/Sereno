import { getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import {
  accessRequired,
  gone,
  handle,
  notFound,
  rateLimited,
  validation,
} from "@/server/http/errors";
import { clientIp } from "@/server/http/ip";
import { listenerWhoFrom } from "@/server/http/listener-who";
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

  const now = getNow(request.headers);
  const result = await subscribe(
    slug,
    input,
    now,
    readListenerToken(request.headers, slug),
    getLocale(request.headers),
    await listenerWhoFrom(request.headers, slug, now),
  );
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "gone") throw gone();
  if (result.kind === "forbidden") throw accessRequired();
  if (result.kind === "needs-start") {
    throw validation("error.startFirst");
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

  const who = await listenerWhoFrom(request.headers, slug, getNow(request.headers));
  const result = await unsubscribe(slug, endpoint, who);
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "forbidden") throw accessRequired();
  return noContent();
});
