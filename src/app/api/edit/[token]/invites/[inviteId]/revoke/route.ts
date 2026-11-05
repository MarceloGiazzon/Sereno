import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle, notFound } from "@/server/http/errors";
import { isUuid, json, rejectCrossSite } from "@/server/http/respond";
import { revokeInvite } from "@/server/services/invites";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string; inviteId: string }> };

/** Revoga o convite: deixa de valer, também para quem já abriu (que perde o acesso e os avisos). Idempotente. */
export const POST = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token, inviteId } = await params;
  const now = getNow(request.headers);
  const key = await editorKeyFrom(token, request.headers, now);
  if (!isUuid(inviteId)) throw notFound();
  return json(await revokeInvite(key, inviteId.toLowerCase(), now));
});
