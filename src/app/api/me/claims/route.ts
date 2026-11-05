import { requireUser } from "@/server/auth/require";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { claimsBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { attachClaims } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Passa para a conta os convites que este aparelho abriu sem ela (12 · 8.5): os tokens que a página `/conta` lê do
 * `localStorage`. É o mesmo `attachClaims` que roda quando uma sessão nasce, só que pelo corpo, para quando o cookie foi
 * apagado e o `localStorage` não. Só passa o convite resgatado que ainda não é de ninguém; um que é de **outra** conta
 * nunca muda de dono. `{ attached }` diz quantos, sem apontar os que ficaram de fora.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  const now = getNow(request.headers);
  const { user } = await requireUser(request.headers, now);
  enforceLimit(limiters().attachClaims, request.headers);
  const { tokens } = await readAccountJson(request, claimsBody);
  return json({ attached: await attachClaims(db, user.id, tokens, now) });
});
