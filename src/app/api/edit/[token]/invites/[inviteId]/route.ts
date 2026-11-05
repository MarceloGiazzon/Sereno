import { getNow } from "@/server/clock";
import { editorKeyFrom } from "@/server/http/editor-key";
import { handle, notFound } from "@/server/http/errors";
import { isUuid, json, readJson, rejectCrossSite } from "@/server/http/respond";
import { inviteLabelBody } from "@/server/http/schemas";
import { updateInviteLabel } from "@/server/services/invites";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ token: string; inviteId: string }> };

/** Muda o "para quem" de um convite desta playlist (até 60 caracteres, aparado). Outro convite, ou outra playlist: 404. */
export const PATCH = handle(async (request: Request, { params }: Context) => {
  rejectCrossSite(request);
  const { token, inviteId } = await params;
  const now = getNow(request.headers);
  const key = await editorKeyFrom(token, request.headers, now);
  if (!isUuid(inviteId)) throw notFound();
  const { label } = await readJson(request, inviteLabelBody);
  return json(await updateInviteLabel(key, inviteId.toLowerCase(), label, now));
});
