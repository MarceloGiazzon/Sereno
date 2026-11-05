import { describe, expect, it } from "vitest";
import type { AuthIdentity, User } from "../db/schema";
import { toAccountView } from "./account";

const NOW = new Date("2026-12-01T12:00:00Z");

const user = (over: Partial<User> = {}): User => ({
  id: "USER_ID_SEGREDO",
  email: "ana@exemplo.com",
  emailVerifiedAt: NOW,
  passwordHash: "scrypt$32768$8$1$SAL_SEGREDO$HASH_SEGREDO",
  displayName: "Ana Souza",
  locale: "es",
  failedLoginCount: 4,
  lockedUntil: NOW,
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});

const identity = (over: Partial<AuthIdentity> = {}): AuthIdentity => ({
  id: "IDENTITY_ID_SEGREDO",
  userId: "USER_ID_SEGREDO",
  provider: "google",
  providerUserId: "SUB_SEGREDO",
  email: "ana@gmail.com",
  createdAt: NOW,
  ...over,
});

const available = { password: true, google: true, facebook: false };

describe("toAccountView", () => {
  it("monta cada campo, e só os que a tela usa", () => {
    expect(
      toAccountView({ user: user(), identities: [identity()], available, ownedPlaylists: 3 }),
    ).toEqual({
      displayName: "Ana Souza",
      email: "ana@exemplo.com",
      emailVerified: true,
      locale: "es",
      hasPassword: true,
      identities: [{ provider: "google", email: "ana@gmail.com" }],
      available: { password: true, google: true, facebook: false },
      ownedPlaylists: 3,
    });
  });

  it("nada que seja segredo vai na view: hash da senha, ids, trava, datas, id do provedor", () => {
    const view = toAccountView({
      user: user(),
      identities: [identity()],
      available,
      ownedPlaylists: 0,
    });
    const text = JSON.stringify(view);
    for (const secret of [
      "USER_ID_SEGREDO",
      "IDENTITY_ID_SEGREDO",
      "SUB_SEGREDO",
      "SAL_SEGREDO",
      "HASH_SEGREDO",
      "scrypt",
      "failedLoginCount",
      "lockedUntil",
      "passwordHash",
    ]) {
      expect(text, secret).not.toContain(secret);
    }
    expect(Object.keys(view).sort()).toEqual([
      "available",
      "displayName",
      "email",
      "emailVerified",
      "hasPassword",
      "identities",
      "locale",
      "ownedPlaylists",
    ]);
  });

  it("conta sem senha, sem e-mail e não verificada", () => {
    const view = toAccountView({
      user: user({ passwordHash: null, email: null, emailVerifiedAt: null }),
      identities: [identity({ provider: "facebook", email: null })],
      available,
      ownedPlaylists: 0,
    });
    expect(view).toMatchObject({
      hasPassword: false,
      email: null,
      emailVerified: false,
      identities: [{ provider: "facebook", email: null }],
    });
  });

  it("uma língua que não é das três vira pt-BR", () => {
    expect(
      toAccountView({ user: user({ locale: "fr" }), identities: [], available, ownedPlaylists: 0 })
        .locale,
    ).toBe("pt-BR");
    for (const locale of ["pt-BR", "es", "en"]) {
      expect(
        toAccountView({ user: user({ locale }), identities: [], available, ownedPlaylists: 0 })
          .locale,
      ).toBe(locale);
    }
  });

  it("`available` é uma cópia, e só com as três formas de entrar (sem o `any` de `authMethods`)", () => {
    const view = toAccountView({
      user: user(),
      identities: [],
      available: { ...available, any: true } as typeof available,
      ownedPlaylists: 0,
    });
    expect(Object.keys(view.available).sort()).toEqual(["facebook", "google", "password"]);
    view.available.facebook = true;
    expect(available.facebook).toBe(false);
  });
});
