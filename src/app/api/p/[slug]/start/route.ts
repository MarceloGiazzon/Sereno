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
  listenerCookie,
  readListenerToken,
  rejectCrossSite,
} from "@/server/http/respond";
import { createRateLimiter } from "@/server/security/rate-limit";
import { startListener } from "@/server/services/listener";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ slug: string }> };

// 30 por hora por IP (05-api.md). Em memória: com várias réplicas, o limite é por réplica.
const limiter = createRateLimiter({ limit: 30, windowMs: 60 * 60 * 1000 });

/**
 * Modo presente: cria o ouvinte e grava o cookie. Quem já tem um cookie válido não ganha outro.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  const { slug } = await params;

  // O navegador avisa quando o pedido nasce em outro site. Aqui isso só serviria para outra
  // página "começar a playlist" de um visitante sem ele saber.
  rejectCrossSite(request);

  const verdict = limiter.check(clientIp(request.headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);

  if (!isSlug(slug)) throw notFound();
  const now = getNow(request.headers);
  const result = await startListener(
    slug,
    now,
    readListenerToken(request.headers, slug),
    await listenerWhoFrom(request.headers, slug, now),
  );

  switch (result.kind) {
    case "not-found":
      throw notFound();
    case "forbidden":
      throw accessRequired();
    case "gone":
      throw gone();
    case "not-per-listener":
      throw validation("error.fixedCalendar");
    case "already-started":
      return json({ ok: true });
    case "started":
      return json({ ok: true }, { headers: { "Set-Cookie": listenerCookie(slug, result.token) } });
  }
});
