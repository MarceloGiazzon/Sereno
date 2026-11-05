import { sendAfterResponse } from "@/app/_lib/after-response";
import { authMethods } from "@/server/auth/config";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { emailBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { resendVerification } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Manda de novo o link de verificação. Sempre 202, com ou sem conta, com ou sem e-mail enviado. */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().resend, request.headers);
  const { email } = await readAccountJson(request, emailBody);
  const { mails } = await resendVerification(email, undefined, getNow(request.headers));
  await sendAfterResponse(mails, "resend");
  return json({ ok: true }, { status: 202 });
});
