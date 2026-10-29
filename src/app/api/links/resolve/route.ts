import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { resolveLinkBody } from "@/server/http/schemas";
import { enforceLimit, limiters } from "@/server/security/limiters";
import { resolveLink } from "@/server/services/links";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Pré-visualização do link no editor. Não exige token, mas só fala com os hosts fixos de
 * `services/links.ts` (nunca com uma URL do usuário) e divide o limite de 60 por hora por IP.
 */
export const POST = handle(async (request: Request) => {
  rejectCrossSite(request);
  enforceLimit(limiters().linkLookup, request.headers);
  const { url } = await readJson(request, resolveLinkBody);
  return json(await resolveLink(url));
});
