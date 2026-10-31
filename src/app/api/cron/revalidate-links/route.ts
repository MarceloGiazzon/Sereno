import { getNow } from "@/server/clock";
import { env } from "@/server/env";
import { handle, notFound, unauthorized } from "@/server/http/errors";
import { json } from "@/server/http/respond";
import { revalidateLinks } from "@/server/jobs/revalidate-links";
import { safeEqual } from "@/server/security/tokens";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * A mesma checagem de links do agendador interno, para a Vercel agendar pelo `vercel.json`. Exige
 * `Authorization: Bearer <CRON_SECRET>`; sem `CRON_SECRET` na instância a rota não existe.
 */
export const GET = handle(async (request: Request) => {
  const secret = env().CRON_SECRET;
  if (!secret) throw notFound();

  const match = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "");
  if (!match || !safeEqual(match[1]!, secret)) throw unauthorized();

  return json(await revalidateLinks(getNow(request.headers)));
});
