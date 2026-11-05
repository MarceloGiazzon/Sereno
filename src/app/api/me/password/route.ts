import { requireUser } from "@/server/auth/require";
import { sessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { handle } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { passwordChangeBody } from "@/server/http/schemas";
import { changePassword } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Trocar a senha (com a atual) ou criar uma (conta que só entrava por Google ou Facebook, e já tem e-mail). Derruba as
 * outras sessões e abre uma nova neste aparelho: a resposta traz o cookie novo.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  const now = getNow(request.headers);
  const { user } = await requireUser(request.headers, now);
  const body = await readAccountJson(request, passwordChangeBody);
  const { view, sessionToken } = await changePassword(user.id, body, now);
  return json(view, { headers: { "Set-Cookie": sessionCookie(sessionToken) } });
});
