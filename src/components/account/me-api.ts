import type { AccountView, OwnedItem, ReceivedItem } from "@/server/views/account";
import { requestJson, type AuthResult } from "./auth-api";

export type { AccountView, OwnedItem, ReceivedItem };

// As chamadas da tela Conta a `/api/me/*` (12 · 9.2). Um sucesso de `GET`, `PATCH`, `POST /password` e `DELETE
// /identities/:provider` traz a `AccountView`; o resto, só `{ ok }` ou nada.

/** A `AccountView` de uma resposta de sucesso, ou `null` se ela não tem a forma esperada. */
export function viewOf(result: AuthResult): AccountView | null {
  if (!result.ok) return null;
  const d = result.data;
  const ok =
    typeof d.displayName === "string" &&
    typeof d.hasPassword === "boolean" &&
    Array.isArray(d.identities) &&
    typeof d.available === "object" &&
    d.available !== null;
  return ok ? (d as unknown as AccountView) : null;
}

export const saveProfile = (
  patch: { displayName?: string; locale?: "pt-BR" | "es" | "en" },
  doFetch?: typeof fetch,
) => requestJson("PATCH", "/api/me", patch, doFetch);

export const changePassword = (
  input: { currentPassword?: string; newPassword: string },
  doFetch?: typeof fetch,
) => requestJson("POST", "/api/me/password", input, doFetch);

export const addEmail = (email: string, doFetch?: typeof fetch) =>
  requestJson("POST", "/api/me/email", { email }, doFetch);

export const unlinkProvider = (provider: "google" | "facebook", doFetch?: typeof fetch) =>
  requestJson("DELETE", `/api/me/identities/${provider}`, undefined, doFetch);

export const logoutAll = (doFetch?: typeof fetch) =>
  requestJson("POST", "/api/me/logout-all", undefined, doFetch);

export const logout = (doFetch?: typeof fetch) =>
  requestJson("POST", "/api/auth/logout", undefined, doFetch);

export const deleteAccount = (
  input: { confirm: string; deletePlaylists: boolean },
  doFetch?: typeof fetch,
) => requestJson("DELETE", "/api/me", input, doFetch);

/** A lista da conta de uma resposta de `GET /api/me/playlists`, ou `null` se ela não tem a forma esperada. */
export function ownedOf(result: AuthResult): OwnedItem[] | null {
  if (!result.ok || !Array.isArray(result.data.owned)) return null;
  const ok = result.data.owned.every(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as OwnedItem).id === "string" &&
      typeof (item as OwnedItem).status === "string",
  );
  return ok ? (result.data.owned as OwnedItem[]) : null;
}

export const listMyPlaylists = (doFetch?: typeof fetch) =>
  requestJson("GET", "/api/me/playlists", undefined, doFetch);

/** Os links de edição que o aparelho guardava (`/e/<token>`), para virarem playlists da conta. */
export const attachLocalPlaylists = (editTokens: string[], doFetch?: typeof fetch) =>
  requestJson("POST", "/api/me/playlists/attach", { editTokens }, doFetch);

/** As “Recebidas” de uma resposta de `GET /api/me/playlists`, ou `null` se ela não tem a forma esperada. */
export function receivedOf(result: AuthResult): ReceivedItem[] | null {
  if (!result.ok || !Array.isArray(result.data.received)) return null;
  const ok = result.data.received.every(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      typeof (item as ReceivedItem).slug === "string" &&
      typeof (item as ReceivedItem).title === "string" &&
      ((item as ReceivedItem).status === "published" || (item as ReceivedItem).status === "paused"),
  );
  return ok ? (result.data.received as ReceivedItem[]) : null;
}

/** Os tokens dos convites que o aparelho guardava (`sereno-received`), para virarem convites da conta (12 · 8.5). */
export const attachClaimTokens = (tokens: string[], doFetch?: typeof fetch) =>
  requestJson("POST", "/api/me/claims", { tokens }, doFetch);
