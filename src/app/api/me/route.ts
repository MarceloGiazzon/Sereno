import { requireUser } from "@/server/auth/require";
import { clearSessionCookie } from "@/server/auth/sessions";
import { getNow } from "@/server/clock";
import { db } from "@/server/db/client";
import { handle } from "@/server/http/errors";
import { NO_STORE, json, readAccountJson, rejectCrossSite } from "@/server/http/respond";
import { deleteAccountBody, profilePatch } from "@/server/http/schemas";
import { deleteAccount, readAccountView, updateProfile } from "@/server/services/accounts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A conta da sessão, como a tela Conta a vê (`AccountView`: nunca o hash da senha nem ids). */
export const GET = handle(async (request: Request) => {
  const { user } = await requireUser(request.headers, getNow(request.headers));
  return json(await readAccountView(db, user));
});

/** Mudar o nome e a língua dos e-mails. */
export const PATCH = handle(async (request: Request) => {
  rejectCrossSite(request);
  const now = getNow(request.headers);
  const { user } = await requireUser(request.headers, now);
  const patch = await readAccountJson(request, profilePatch);
  return json(await updateProfile(user.id, patch, now));
});

/**
 * Apagar a conta. `confirm` é o e-mail (ou o nome, se não há e-mail); `deletePlaylists` diz se as playlists que a conta
 * criou saem junto. 204 e o cookie da sessão apagado.
 */
export const DELETE = handle(async (request: Request) => {
  rejectCrossSite(request);
  const { user } = await requireUser(request.headers, getNow(request.headers));
  const body = await readAccountJson(request, deleteAccountBody);
  await deleteAccount(user.id, body);
  return new Response(null, {
    status: 204,
    headers: { "Cache-Control": NO_STORE, "Set-Cookie": clearSessionCookie() },
  });
});
