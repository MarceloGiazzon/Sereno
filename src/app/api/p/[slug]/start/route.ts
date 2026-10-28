import { getNow } from "@/server/clock";
import { forbidden, gone, handle, notFound, rateLimited, validation } from "@/server/http/errors";
import { clientIp } from "@/server/http/ip";
import { isSlug, json, listenerCookie, readListenerToken } from "@/server/http/respond";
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
  if (request.headers.get("sec-fetch-site") === "cross-site") throw forbidden();

  const verdict = limiter.check(clientIp(request.headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);

  if (!isSlug(slug)) throw notFound();
  const result = await startListener(
    slug,
    getNow(request.headers),
    readListenerToken(request.headers, slug),
  );

  switch (result.kind) {
    case "not-found":
      throw notFound();
    case "gone":
      throw gone();
    case "not-per-listener":
      throw validation("Esta playlist libera as faixas em datas fixas: não há o que começar.");
    case "already-started":
      return json({ ok: true });
    case "started":
      return json({ ok: true }, { headers: { "Set-Cookie": listenerCookie(slug, result.token) } });
  }
});
