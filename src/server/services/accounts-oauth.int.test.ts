import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { resolveSession } from "../auth/sessions";
import type { OAuthProfile } from "../auth/oauth";
import { db } from "../db/client";
import { authIdentities, emailTokens, invites, sessions, users } from "../db/schema";
import * as usersRepo from "../repos/users";
import { hashPassword, verifyPassword } from "../security/password";
import { hashToken, newToken } from "../security/tokens";
import { seedPlaylist } from "../test/fixtures";
import { linkIdentity, login, signInWithProfile, signup } from "./accounts";

const NOW = new Date("2026-12-01T12:00:00Z");
const after = (ms: number) => new Date(NOW.getTime() + ms);
const CONTEXT = { locale: "pt-BR" as const, claimTokens: [] as string[], next: undefined };

const profile = (over: Partial<OAuthProfile> = {}): OAuthProfile => ({
  providerUserId: "g-1",
  email: "ana@exemplo.com",
  emailVerified: true,
  name: "Ana Souza",
  ...over,
});

const identitiesOf = async (userId: string) =>
  db.select().from(authIdentities).where(eq(authIdentities.userId, userId));

async function ok(promise: ReturnType<typeof signInWithProfile>) {
  const outcome = await promise;
  if (outcome.kind !== "ok") throw new Error(`esperava ok, veio ${outcome.kind}`);
  return outcome.signedIn;
}

describe("signInWithProfile: Google", () => {
  it("regra 5: cria a conta com o e-mail já verificado, o nome e a identidade, e abre a sessão", async () => {
    const signedIn = await ok(
      signInWithProfile("google", profile(), { ...CONTEXT, locale: "es" }, NOW),
    );

    const [user] = await db.select().from(users);
    expect(user).toMatchObject({
      email: "ana@exemplo.com",
      emailVerifiedAt: NOW,
      displayName: "Ana Souza",
      locale: "es",
      passwordHash: null,
    });
    expect(await identitiesOf(user!.id)).toMatchObject([
      { provider: "google", providerUserId: "g-1", email: "ana@exemplo.com" },
    ]);
    expect(signedIn.next).toBe("/conta");
    expect((await resolveSession(db, signedIn.sessionToken, NOW))?.user.id).toBe(user!.id);
  });

  it("o nome do perfil é cortado em 60 caracteres", async () => {
    await ok(signInWithProfile("google", profile({ name: "x".repeat(100) }), CONTEXT, NOW));
    expect((await db.select().from(users))[0]!.displayName).toHaveLength(60);
  });

  it("o `next` volta pelo `safeNextPath`", async () => {
    const good = await ok(
      signInWithProfile("google", profile(), { ...CONTEXT, next: "/c/abc" }, NOW),
    );
    expect(good.next).toBe("/c/abc");
    const bad = await ok(
      signInWithProfile("google", profile(), { ...CONTEXT, next: "https://mal.com" }, NOW),
    );
    expect(bad.next).toBe("/conta");
  });

  it("regra 1: a identidade que já existe entra na mesma conta, sem criar outra nem mudar nada", async () => {
    await ok(signInWithProfile("google", profile(), CONTEXT, NOW));
    const [before] = await db.select().from(users);
    const again = await ok(
      signInWithProfile(
        "google",
        profile({ name: "Outro Nome", email: "trocou@exemplo.com" }),
        CONTEXT,
        after(60_000),
      ),
    );
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(authIdentities)).toHaveLength(1);
    expect(await usersRepo.findById(db, before!.id)).toMatchObject({
      email: "ana@exemplo.com",
      displayName: "Ana Souza",
    });
    expect((await resolveSession(db, again.sessionToken, after(60_000)))?.user.id).toBe(before!.id);
  });

  it("cada login abre uma sessão nova", async () => {
    const a = await ok(signInWithProfile("google", profile(), CONTEXT, NOW));
    const b = await ok(signInWithProfile("google", profile(), CONTEXT, NOW));
    expect(a.sessionToken).not.toBe(b.sessionToken);
    expect(await db.select().from(sessions)).toHaveLength(2);
  });

  it("regra 2: e-mail verificado de uma conta **verificada** liga a identidade a ela e entra", async () => {
    const existing = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      passwordHash: await hashPassword("minha senha de antes"),
      displayName: "Ana Antiga",
      emailVerifiedAt: NOW,
    });
    const signedIn = await ok(signInWithProfile("google", profile(), CONTEXT, after(60_000)));

    expect(await db.select().from(users)).toHaveLength(1);
    expect((await resolveSession(db, signedIn.sessionToken, after(60_000)))?.user.id).toBe(
      existing.id,
    );
    expect(await identitiesOf(existing.id)).toHaveLength(1);
    // A senha e o nome continuam: ligar não mexe no resto.
    const row = (await usersRepo.findById(db, existing.id))!;
    expect(row.displayName).toBe("Ana Antiga");
    expect(await verifyPassword("minha senha de antes", row.passwordHash!)).toBe(true);
    await login(
      { email: "ana@exemplo.com", password: "minha senha de antes" },
      [],
      after(2 * 60_000),
    );
  });

  it("regra 3: conta **não verificada** é assumida pelo Google: verifica, apaga a senha e os links, e entra", async () => {
    // Alguém cadastrou o e-mail da Ana antes dela, com a senha dele.
    const { mails } = await signup(
      { email: "ana@exemplo.com", password: "senha do impostor", displayName: "Impostor" },
      "pt-BR",
      NOW,
    );
    expect(mails).toHaveLength(1);
    const [squatted] = await db.select().from(users);
    expect(squatted!.passwordHash).not.toBeNull();
    expect(await db.select().from(emailTokens)).toHaveLength(1);

    const signedIn = await ok(signInWithProfile("google", profile(), CONTEXT, after(60_000)));

    const row = (await usersRepo.findById(db, squatted!.id))!;
    expect(row.emailVerifiedAt).toEqual(after(60_000));
    expect(row.passwordHash).toBeNull(); // a senha do impostor não entra mais
    expect(await db.select().from(emailTokens)).toHaveLength(0); // o link de verificação dele também não
    expect((await resolveSession(db, signedIn.sessionToken, after(60_000)))?.user.id).toBe(
      squatted!.id,
    );
    expect(await db.select().from(users)).toHaveLength(1);
    // O impostor não consegue entrar nem pela senha nem pelo link.
    await expect(
      login({ email: "ana@exemplo.com", password: "senha do impostor" }, [], after(2 * 60_000)),
    ).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });
  });

  it("e-mail que o Google não garante não liga nem reivindica nada: nasce uma conta sem e-mail", async () => {
    const existing = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    await ok(
      signInWithProfile(
        "google",
        profile({ emailVerified: false, providerUserId: "g-2" }),
        CONTEXT,
        NOW,
      ),
    );
    const rows = await db.select().from(users);
    expect(rows).toHaveLength(2);
    const created = rows.find((u) => u.id !== existing.id)!;
    expect(created).toMatchObject({ email: null, emailVerifiedAt: null });
    expect(await identitiesOf(existing.id)).toHaveLength(0); // a conta da Ana não ganhou uma identidade de alguém que só disse ter o e-mail
  });

  it("perfil sem e-mail também nasce sem e-mail", async () => {
    await ok(
      signInWithProfile("google", profile({ email: null, emailVerified: false }), CONTEXT, NOW),
    );
    expect((await db.select().from(users))[0]).toMatchObject({
      email: null,
      emailVerifiedAt: null,
    });
  });

  it("o e-mail é comparado já normalizado: o Google manda em maiúsculas e a conta está em minúsculas", async () => {
    // O `profile` do Google já chega normalizado (`normalizeEmail`), e é assim que a conta foi gravada.
    await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    await ok(signInWithProfile("google", profile(), CONTEXT, NOW));
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("vários retornos ao mesmo tempo da mesma pessoa criam uma conta só (os que perdem tentam de novo)", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => signInWithProfile("google", profile(), CONTEXT, NOW)),
    );
    expect(results.every((r) => r.kind === "ok")).toBe(true);
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await db.select().from(authIdentities)).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(8);
  });

  it("o mesmo ao ligar a identidade: duas ligações ao mesmo tempo, uma só vence", async () => {
    const user = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    const results = await Promise.all(
      Array.from({ length: 6 }, () => linkIdentity(user.id, "google", profile(), NOW)),
    );
    expect(results.filter((r) => r === "linked")).toHaveLength(1);
    expect(results.filter((r) => r === "already-linked")).toHaveLength(5);
    expect(await identitiesOf(user.id)).toHaveLength(1);
  });

  it("a mesma disputa, várias rodadas (a perdedora lia a identidade do vencedor entre as duas consultas e dava `provider-taken`)", async () => {
    for (let round = 0; round < 6; round++) {
      const user = await usersRepo.insert(db, {
        email: `rodada${round}@exemplo.com`,
        displayName: "Ana",
        emailVerifiedAt: NOW,
      });
      const sub = `sub-rodada-${round}`;
      const results = await Promise.all(
        Array.from({ length: 8 }, () =>
          linkIdentity(user.id, "google", profile({ providerUserId: sub }), NOW),
        ),
      );
      expect(
        results.filter((r) => r === "linked"),
        `rodada ${round}`,
      ).toHaveLength(1);
      expect(
        results.filter((r) => r === "already-linked"),
        `rodada ${round}`,
      ).toHaveLength(7);
    }
  });

  it("outra identidade do mesmo provedor continua sendo `provider-taken`", async () => {
    const user = await usersRepo.insert(db, {
      email: "ana2@exemplo.com",
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    expect(await linkIdentity(user.id, "google", profile({ providerUserId: "um" }), NOW)).toBe(
      "linked",
    );
    expect(await linkIdentity(user.id, "google", profile({ providerUserId: "um" }), NOW)).toBe(
      "already-linked",
    );
    expect(await linkIdentity(user.id, "google", profile({ providerUserId: "dois" }), NOW)).toBe(
      "provider-taken",
    );
  });

  it("anexa os convites que o aparelho resgatou sem conta, só os que ainda não são de ninguém", async () => {
    const playlist = await seedPlaylist({ audience: "invite" });
    const mine = newToken();
    const taken = newToken();
    const other = await usersRepo.insert(db, {
      email: "bia@exemplo.com",
      displayName: "Bia",
      emailVerifiedAt: NOW,
    });
    const mk = (claimToken: string, over = {}) =>
      db
        .insert(invites)
        .values({
          playlistId: playlist.id,
          code: newToken(),
          status: "claimed",
          claimedAt: NOW,
          claimTokenHash: hashToken(claimToken),
          ...over,
        })
        .returning()
        .then((rows) => rows[0]!);
    const a = await mk(mine);
    const b = await mk(taken, { claimedUserId: other.id });

    await ok(
      signInWithProfile("google", profile(), { ...CONTEXT, claimTokens: [mine, taken] }, NOW),
    );
    const user = (await db.select().from(users).where(eq(users.email, "ana@exemplo.com")))[0]!;
    const owner = async (id: string) =>
      (await db.select().from(invites).where(eq(invites.id, id)))[0]!.claimedUserId;
    expect(await owner(a.id)).toBe(user.id);
    expect(await owner(b.id)).toBe(other.id);
  });
});

describe("signInWithProfile: Facebook", () => {
  const facebook = (over: Partial<OAuthProfile> = {}) =>
    profile({ providerUserId: "f-1", emailVerified: false, ...over });

  it("regra 5: a conta nasce **sem e-mail** (o e-mail fica só na identidade) e sem verificação", async () => {
    await ok(signInWithProfile("facebook", facebook(), CONTEXT, NOW));
    const [user] = await db.select().from(users);
    expect(user).toMatchObject({ email: null, emailVerifiedAt: null, displayName: "Ana Souza" });
    expect(await identitiesOf(user!.id)).toMatchObject([
      { provider: "facebook", providerUserId: "f-1", email: "ana@exemplo.com" },
    ]);
  });

  it("regra 4: com o e-mail de uma conta que já existe, não liga: `email-in-use`, e nada muda", async () => {
    const existing = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      passwordHash: await hashPassword("minha senha"),
      displayName: "Ana",
      emailVerifiedAt: NOW,
    });
    const outcome = await signInWithProfile("facebook", facebook(), CONTEXT, NOW);
    expect(outcome).toEqual({ kind: "email-in-use" });
    expect(await db.select().from(users)).toHaveLength(1);
    expect(await identitiesOf(existing.id)).toHaveLength(0);
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("a regra 4 vale também para conta não verificada (o Facebook nunca assume nada)", async () => {
    await signup(
      { email: "ana@exemplo.com", password: "senha do impostor", displayName: "Impostor" },
      "pt-BR",
      NOW,
    );
    expect(await signInWithProfile("facebook", facebook(), CONTEXT, NOW)).toEqual({
      kind: "email-in-use",
    });
    const [row] = await db.select().from(users);
    expect(row!.passwordHash).not.toBeNull(); // a conta continua como estava
  });

  it("a identidade que já existe entra, mesmo que o e-mail do Facebook agora seja de outra conta", async () => {
    await ok(signInWithProfile("facebook", facebook(), CONTEXT, NOW));
    await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      displayName: "Outra",
      emailVerifiedAt: NOW,
    });
    await ok(signInWithProfile("facebook", facebook(), CONTEXT, after(1000)));
  });

  it("o mesmo id em outro provedor é outra pessoa", async () => {
    await ok(
      signInWithProfile(
        "google",
        profile({ providerUserId: "123", email: null, emailVerified: false }),
        CONTEXT,
        NOW,
      ),
    );
    await ok(
      signInWithProfile("facebook", facebook({ providerUserId: "123", email: null }), CONTEXT, NOW),
    );
    expect(await db.select().from(users)).toHaveLength(2);
  });
});

describe("linkIdentity (o modo `link`, “Ligar o Google” em Conta)", () => {
  const account = () =>
    usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana", emailVerifiedAt: NOW });

  it("põe a identidade na conta", async () => {
    const user = await account();
    expect(await linkIdentity(user.id, "google", profile(), NOW)).toBe("linked");
    expect(await identitiesOf(user.id)).toMatchObject([
      { provider: "google", providerUserId: "g-1" },
    ]);
  });

  it("ligar de novo a mesma identidade não muda nada", async () => {
    const user = await account();
    await linkIdentity(user.id, "google", profile(), NOW);
    expect(await linkIdentity(user.id, "google", profile(), NOW)).toBe("already-linked");
    expect(await identitiesOf(user.id)).toHaveLength(1);
  });

  it("identidade que já é de outra conta: `in-use`, e nada muda nas duas", async () => {
    const ana = await account();
    const bia = await usersRepo.insert(db, {
      email: "bia@exemplo.com",
      displayName: "Bia",
      emailVerifiedAt: NOW,
    });
    await linkIdentity(bia.id, "google", profile(), NOW);
    expect(await linkIdentity(ana.id, "google", profile(), NOW)).toBe("in-use");
    expect(await identitiesOf(ana.id)).toHaveLength(0);
    expect(await identitiesOf(bia.id)).toHaveLength(1);
  });

  it("a conta que já tem outro Google: `provider-taken`", async () => {
    const user = await account();
    await linkIdentity(user.id, "google", profile(), NOW);
    expect(await linkIdentity(user.id, "google", profile({ providerUserId: "g-2" }), NOW)).toBe(
      "provider-taken",
    );
    expect(await identitiesOf(user.id)).toHaveLength(1);
  });

  it("um Google e um Facebook na mesma conta", async () => {
    const user = await account();
    await linkIdentity(user.id, "google", profile(), NOW);
    expect(await linkIdentity(user.id, "facebook", profile({ providerUserId: "f-1" }), NOW)).toBe(
      "linked",
    );
    expect(await identitiesOf(user.id)).toHaveLength(2);
  });

  it("não mexe no e-mail, na senha nem na verificação da conta", async () => {
    const user = await usersRepo.insert(db, {
      email: "ana@exemplo.com",
      passwordHash: await hashPassword("minha senha"),
      displayName: "Ana",
    });
    await linkIdentity(user.id, "google", profile(), NOW);
    const row = (await usersRepo.findById(db, user.id))!;
    expect(row.emailVerifiedAt).toBeNull();
    expect(await verifyPassword("minha senha", row.passwordHash!)).toBe(true);
  });
});
