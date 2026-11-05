import { sendAfterResponse } from "@/app/_lib/after-response";
import { authMethods } from "@/server/auth/config";
import { getNow } from "@/server/clock";
import { handle, notFound } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { signupBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { signup } from "@/server/services/accounts";
import { getLocale } from "@/i18n";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Cria a conta (ou, para um e-mail que já existe, avisa quem é dono dele). **Sempre 202 com o mesmo corpo**:
 * a resposta não diz se o e-mail já tinha conta, e o e-mail sai depois dela. Só existe com o e-mail e senha
 * ligado (SMTP); senão 404.
 */
export const POST = handle(async (request: Request) => {
  if (!authMethods().password) throw notFound();
  rejectCrossSite(request);
  enforceLimit(limiters().signup, request.headers);
  const body = await readAccountJson(request, signupBody);
  const { mails } = await signup(body, getLocale(request.headers), getNow(request.headers));
  await sendAfterResponse(mails, "signup");
  return json({ ok: true }, { status: 202 });
});
