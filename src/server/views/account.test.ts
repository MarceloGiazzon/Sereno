import { describe, expect, it } from "vitest";
import type { AuthIdentity, Playlist, User } from "../db/schema";
import { toAccountView, toOwnedItem, toReceivedItem } from "./account";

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

const playlist = (over: Partial<Playlist> = {}): Playlist => ({
  id: "11111111-1111-4111-8111-111111111111",
  slug: "dezembro-k7qx9m2p",
  editTokenHash: "EDIT_TOKEN_HASH_SEGREDO",
  title: "Dezembro",
  description: "DESCRICAO_SEGREDO",
  creatorName: "Ana",
  timezone: "UTC",
  releaseTime: "00:00",
  startDate: "2026-12-01",
  calendarMode: "fixed",
  dayLengthSeconds: 86_400,
  epilogue: "EPILOGO_SEGREDO",
  repliesEnabled: false,
  theme: "sereno",
  ownerUserId: "USER_ID_SEGREDO",
  audience: "link",
  status: "published",
  publishedAt: NOW,
  removedAt: null,
  createdAt: NOW,
  updatedAt: new Date("2026-12-01T10:30:00Z"),
  ...over,
});

describe("toOwnedItem", () => {
  const base = "https://sereno.example.com";

  it("monta cada campo, e só os que a lista usa", () => {
    expect(toOwnedItem({ playlist: playlist(), trackCount: 5, baseUrl: base })).toEqual({
      id: "11111111-1111-4111-8111-111111111111",
      slug: "dezembro-k7qx9m2p",
      title: "Dezembro",
      status: "published",
      audience: "link",
      publicUrl: "https://sereno.example.com/p/dezembro-k7qx9m2p",
      trackCount: 5,
      updatedAt: "2026-12-01T10:30:00.000Z",
    });
  });

  it("nem o hash do token, nem o dono, nem o conteúdo saem", () => {
    const text = JSON.stringify(
      toOwnedItem({ playlist: playlist(), trackCount: 0, baseUrl: base }),
    );
    for (const secret of [
      "EDIT_TOKEN_HASH",
      "USER_ID_SEGREDO",
      "DESCRICAO",
      "EPILOGO",
      "ownerUserId",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("o endereço público só existe com página: publicada e pausada sim; rascunho e removida não", () => {
    const url = (status: Playlist["status"]) =>
      toOwnedItem({ playlist: playlist({ status }), trackCount: 0, baseUrl: base }).publicUrl;
    expect(url("published")).toBe(`${base}/p/dezembro-k7qx9m2p`);
    expect(url("paused")).toBe(`${base}/p/dezembro-k7qx9m2p`);
    expect(url("draft")).toBeNull();
    expect(url("removed")).toBeNull();
  });

  it("estado e audiência seguem a playlist", () => {
    const item = toOwnedItem({
      playlist: playlist({ status: "paused", audience: "invite", title: "" }),
      trackCount: 2,
      baseUrl: base,
    });
    expect(item).toMatchObject({ status: "paused", audience: "invite", title: "", trackCount: 2 });
  });
});

describe("toReceivedItem", () => {
  it("monta cada campo, e só os que a lista usa", () => {
    expect(
      toReceivedItem({ playlist: playlist(), claimedAt: new Date("2026-12-03T14:20:00Z") }),
    ).toEqual({
      slug: "dezembro-k7qx9m2p",
      title: "Dezembro",
      creatorName: "Ana",
      status: "published",
      claimedAt: "2026-12-03T14:20:00.000Z",
    });
  });

  it("pausada vira paused; o resto vira published (o repositório só deixa entrar essas duas)", () => {
    const status = (s: Playlist["status"]) =>
      toReceivedItem({ playlist: playlist({ status: s }), claimedAt: NOW }).status;
    expect(status("paused")).toBe("paused");
    expect(status("published")).toBe("published");
  });

  it("nada das faixas nem do dono, do hash do token ou do conteúdo", () => {
    const text = JSON.stringify(toReceivedItem({ playlist: playlist(), claimedAt: NOW }));
    for (const secret of [
      "EDIT_TOKEN_HASH",
      "USER_ID_SEGREDO",
      "DESCRICAO",
      "EPILOGO",
      "ownerUserId",
      "audience",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("sem o nome de quem criou: null", () => {
    expect(
      toReceivedItem({ playlist: playlist({ creatorName: null }), claimedAt: NOW }).creatorName,
    ).toBeNull();
  });
});
