import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { handle, notFound, unauthorized } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { notifyReleases } from "@/server/jobs/notify-releases";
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

  return json(await notifyReleases(getNow(request.headers)));
});
