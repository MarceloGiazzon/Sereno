import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { handle, notFound, unauthorized } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { recordRun } from "@/server/jobs/health";
import { notifyReleases } from "@/server/jobs/notify-releases";
import { ensureWake } from "@/server/jobs/wake";
import { safeEqual } from "@/server/security/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * O mesmo aviso do agendador interno, para a Vercel agendar pelo `vercel.json`. Exige
 * `Authorization: Bearer <CRON_SECRET>` (a Vercel manda sozinha); sem `CRON_SECRET` na instância a
 * rota não existe.
 */
export const GET = handle(async (request: Request) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw notFound();

  const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match || !safeEqual(match[1]!, secret)) throw unauthorized();

  const now = getNow(request.headers);
  const result = await notifyReleases(now);
  await recordRun("cron", now, result);
  // Rede de segurança: se o encadeamento de despertares quebrou (fila fora do ar, mensagem perdida), o
  // cron diário o refaz.
  await ensureWake(now);
  return json(result);
});
