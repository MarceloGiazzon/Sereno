import { sendAfterResponse } from "@/app/_lib/after-response";
import { requireUser } from "@/server/auth/require";
import { authMethods } from "@/server/auth/config";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { addEmailBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { addEmail } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pôr um e-mail numa conta que não tem (a do Facebook): grava como não verificado e manda o link. 202 sempre, também
 * quando o e-mail já é de outra conta (o dono dele recebe o aviso, e nada é ligado). Só existe com o e-mail ligado.
 */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  const now = getNow(request.headers);
  const { user } = await requireUser(request.headers, now);
  enforceLimit(limiters().resend, request.headers);
  const { email } = await readAccountJson(request, addEmailBody);
  const { mails } = await addEmail(user.id, email, now);
  await sendAfterResponse(mails, "me-email");
  return json({ ok: true }, { status: 202 });
});
