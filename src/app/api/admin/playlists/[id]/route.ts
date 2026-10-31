import { getNow } from "@/server/clock";
import { handle, locked, notFound, unauthorized } from "@/server/http/errors";
import { isUuid, json, readJson, rejectCrossSite } from "@/server/http/respond";
import { adminAction } from "@/server/http/schemas";
import { wakeAfterChange } from "@/server/jobs/wake";
import { adminEnabled, bearerToken, checkAdminToken } from "@/server/security/admin";
import { moderate } from "@/server/services/reports";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

/**
 * Remove, restaura ou resolve uma denúncia de uma playlist. Exige `Authorization: Bearer
 * <ADMIN_TOKEN>`; sem `ADMIN_TOKEN` na instância a rota não existe (404). A autenticação vem antes
 * de qualquer outra coisa: quem não tem o token não descobre sequer quais ids existem.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  if (!adminEnabled()) throw notFound();
  if (!checkAdminToken(bearerToken(request.headers))) throw unauthorized();

  const { id } = await params;
  if (!isUuid(id)) throw notFound();
  const action = await readJson(request, adminAction);

  const result = await moderate(id, action, getNow(request.headers));
  if (result.kind === "not-found") throw notFound();
  if (result.kind === "wrong-state") {
    throw locked(
      action.action === "remove"
        ? "Só uma playlist publicada pode ser removida."
        : "Só uma playlist removida pode ser restaurada.",
    );
  }
  await wakeAfterChange(); // restaurar devolve as assinaturas da playlist à fila de avisos
  return json({ ok: true, status: result.status });
});
