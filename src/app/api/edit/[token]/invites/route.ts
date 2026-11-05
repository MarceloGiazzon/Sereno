import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle } from "@/server/http/errors";
import { json, readJson, rejectCrossSite } from "@/server/http/respond";
import { generateInvitesBody } from "@/server/http/schemas";
import { generateInvites } from "@/server/services/invites";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string }> };

/**
 * Gera convites (M9, 12 · 8.7): `{ labels }` (um por nome, os vazios saem) ou `{ count }` (sem nome), de 1 a 50 de cada
 * vez e até 200 por playlist (409 `LIMIT`). Funciona também num rascunho; removida, 410. Saída: `EditorView` com os
 * convites novos.
 */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token } = await params;
  const now = getNow(request.headers);
  const key = await editorKeyFrom(token, request.headers, now);
  const body = await readJson(request, generateInvitesBody);
  return json(await generateInvites(key, body, now), { status: 201 });
});
