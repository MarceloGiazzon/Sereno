import { describe, expect, it } from "vitest";
import { createSession } from "../auth/sessions";
import { db } from "../db/client";
import * as usersRepo from "../repos/users";
import { newToken } from "../security/tokens";
import { editorKeyFrom, resolveEditorKey, tokenKey } from "./editor-key";
import { HttpError } from "./errors";

const NOW = new Date("2026-12-01T12:00:00Z");
const ID = "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f";

async function account(email: string) {
  const user = await usersRepo.insert(db, {
    email,
    passwordHash: "x",
    displayName: "Ana",
    emailVerifiedAt: NOW,
  });
  return { user, session: await createSession(db, user.id, NOW) };
}

async function notFound(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status: 404, code: "NOT_FOUND" });
}

describe("tokenKey", () => {
  it("o token sozinho, sem conta", () => {
    expect(tokenKey("abc")).toEqual({ kind: "token", token: "abc", userId: null });
    expect(tokenKey("abc", "u1")).toEqual({ kind: "token", token: "abc", userId: "u1" });
  });
});

describe("resolveEditorKey", () => {
  it("um token de 24 caracteres é a chave de sempre, com ou sem sessão", async () => {
    const token = newToken();
    expect(await resolveEditorKey(token, undefined, NOW)).toEqual({
      kind: "token",
      token,
      userId: null,
    });
    const { user, session } = await account("ana@exemplo.com");
    expect(await resolveEditorKey(token, session, NOW)).toEqual({
      kind: "token",
      token,
      userId: user.id,
    });
  });

  it("um token com a sessão errada ou vencida vale como sem sessão (não dá erro)", async () => {
    const token = newToken();
    expect(await resolveEditorKey(token, newToken(), NOW)).toMatchObject({ userId: null });
    const { session } = await account("ana@exemplo.com");
    const later = new Date(NOW.getTime() + 40 * 86_400_000);
    expect(await resolveEditorKey(token, session, later)).toMatchObject({ userId: null });
  });

  it("o id da playlist com a sessão vira a chave do dono (em minúsculas)", async () => {
    const { user, session } = await account("ana@exemplo.com");
    expect(await resolveEditorKey(ID.toUpperCase(), session, NOW)).toEqual({
      kind: "owner",
      playlistId: ID,
      userId: user.id,
    });
  });

  it("o id sem sessão, com sessão que não existe ou vencida: 404, igual a um token errado", async () => {
    await notFound(resolveEditorKey(ID, undefined, NOW));
    await notFound(resolveEditorKey(ID, newToken(), NOW));
    const { session } = await account("ana@exemplo.com");
    await notFound(resolveEditorKey(ID, session, new Date(NOW.getTime() + 40 * 86_400_000)));
  });

  it("qualquer outra coisa é 404, com ou sem sessão", async () => {
    const { session } = await account("ana@exemplo.com");
    for (const segment of [
      "",
      "curto",
      "x".repeat(23),
      "x".repeat(25),
      `${ID}0`,
      "../etc",
      "%00",
    ]) {
      await notFound(resolveEditorKey(segment, session, NOW));
      await notFound(resolveEditorKey(segment, undefined, NOW));
    }
  });
});

describe("editorKeyFrom", () => {
  it("lê a sessão do cabeçalho Cookie", async () => {
    const { user, session } = await account("ana@exemplo.com");
    const headers = new Headers({ cookie: `sereno_session=${session}` });
    expect(await editorKeyFrom(ID, headers, NOW)).toMatchObject({
      kind: "owner",
      userId: user.id,
    });
    await notFound(editorKeyFrom(ID, new Headers(), NOW));
  });
});
