import { isProviderId } from "@/server/auth/providers";
import { requireUser } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, rejectCrossSite } from "@/server/http/respond";
import { unlinkIdentity } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ provider: string }> };

/**
 * Desligar o Google ou o Facebook da conta. 409 `LOCKED` (`error.lastLoginMethod`) se for a última forma de entrar;
 * 404 se a conta não tinha esse provedor ligado.
 */
export const DELETE = handle(async (request: Request, context: Context) => {
  rejectCrossSite(request);
  const { user } = await requireUser(request.headers, getNow(request.headers));
  const provider = (await context.params).provider;
  if (!isProviderId(provider)) throw notFound();
  return json(await unlinkIdentity(user.id, provider));
});
