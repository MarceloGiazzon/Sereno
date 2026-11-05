import { sendAfterResponse } from "@/app/_lib/after-response";
import { authMethods } from "@/server/auth/config";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { emailBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { requestPasswordReset } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** "Esqueci a senha": manda o link de 1 hora se houver conta. Sempre 202, com ou sem conta. */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().forgot, request.headers);
  const { email } = await readAccountJson(request, emailBody);
  const { mails } = await requestPasswordReset(email, getNow(request.headers));
  await sendAfterResponse(mails, "forgot");
  return json({ ok: true }, { status: 202 });
});
