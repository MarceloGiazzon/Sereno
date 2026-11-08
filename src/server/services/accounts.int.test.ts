import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { resolveSession } from "../auth/sessions";
import { db } from "../db/client";
import { emailTokens, invites, sessions, users } from "../db/schema";
import { HttpError } from "../http/errors";
import type { Mail } from "../mail/transport";
import * as usersRepo from "../repos/users";
import { hashPassword, verifyPassword } from "../security/password";
import { hashToken, newToken } from "../security/tokens";
import { seedPlaylist } from "../test/fixtures";
import {
  attachClaims,
  LOCK_MS,
  login,
  requestPasswordReset,
  resendVerification,
  resetPasswordWithToken,
  signup,
  verifyEmailToken,
} from "./accounts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const NOW = new Date("2026-12-01T12:00:00Z");
const after = (ms: number) => new Date(NOW.getTime() + ms);

const SIGNUP = { email: "ana@exemplo.com", password: "uma senha boa", displayName: "Ana" };
const PASSWORD = "uma senha boa";

/** O token do link que está no e-mail. */
function tokenIn(mail: Mail): string {
  const link = /https?:\/\/\S+/.exec(mail.text)?.[0];
  if (!link) throw new Error("e-mail sem link");
  const token = new URL(link).searchParams.get("token");
  if (!token) throw new Error("link sem token");
  return token;
}
const linkIn = (mail: Mail) => new URL(/https?:\/\/\S+/.exec(mail.text)![0]);

async function allTokens(userId: string) {
  return db.select().from(emailTokens).where(eq(emailTokens.userId, userId));
}

async function verifiedUser(email = "ana@exemplo.com", password = PASSWORD) {
  return usersRepo.insert(db, {
    email,
    passwordHash: await hashPassword(password),
    displayName: "Ana",
    emailVerifiedAt: NOW,
  });
}

async function expectError(promise: Promise<unknown>, status: number, code: string) {
  const error = await promise.then(
    () => {
      throw new Error("deveria ter lançado");
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status, code });
  return error as HttpError;
}

describe("signup", () => {
  it("e-mail novo: cria a conta sem verificar e manda o link de verificação", async () => {
    const { mails } = await signup({ ...SIGNUP, next: undefined }, "es", NOW);

    const [user] = await db.select().from(users);
    expect(user).toMatchObject({
      email: "ana@exemplo.com",
      displayName: "Ana",
      locale: "es",
      emailVerifiedAt: null,
      failedLoginCount: 0,
    });
    expect(user!.passwordHash).toMatch(/^scrypt\$/);
    expect(user!.passwordHash).not.toContain(PASSWORD);
    expect(await verifyPassword(PASSWORD, user!.passwordHash!)).toBe(true);

    expect(mails).toHaveLength(1);
    expect(mails[0]!.to).toBe("ana@exemplo.com");
    expect(mails[0]!.subject).toBe("Confirma tu correo en Sereno"); // a língua do pedido
    expect(linkIn(mails[0]!).pathname).toBe("/verificar-email");
    expect(linkIn(mails[0]!).origin).toBe("http://127.0.0.1:3000");
    // O banco guarda só o hash do token, com validade de 24 horas.
    const [row] = await allTokens(user!.id);
    expect(row).toMatchObject({
      kind: "verify",
      tokenHash: hashToken(tokenIn(mails[0]!)),
      usedAt: null,
    });
    expect(row!.expiresAt).toEqual(after(24 * HOUR));
    expect(JSON.stringify(row)).not.toContain(tokenIn(mails[0]!));
  });

  it("o `next` vai no link só se for um caminho deste site", async () => {
    const { mails: ok } = await signup({ ...SIGNUP, next: "/c/abc" }, "pt-BR", NOW);
    expect(linkIn(ok[0]!).searchParams.get("next")).toBe("/c/abc");

    const { mails: bad } = await signup(
      { ...SIGNUP, next: "https://mal.com" },
      "pt-BR",
      after(2 * HOUR),
    );
    expect(linkIn(bad[0]!).searchParams.get("next")).toBeNull();
  });

  it("e-mail de conta verificada: não muda nada e manda “você já tem uma conta”, com o link de nova senha", async () => {
    const user = await verifiedUser();
    const before = (await usersRepo.findById(db, user.id))!;

    const { mails } = await signup(
      {
        email: "ana@exemplo.com",
        password: "outra senha totalmente nova",
        displayName: "Impostora",
      },
      "pt-BR",
      NOW,
    );

    const after_ = (await usersRepo.findById(db, user.id))!;
    expect(after_.passwordHash).toBe(before.passwordHash);
    expect(after_.displayName).toBe("Ana");
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe("Você já tem uma conta no Sereno");
    expect(linkIn(mails[0]!).pathname).toBe("/redefinir-senha");
    expect(await allTokens(user.id)).toMatchObject([{ kind: "reset" }]);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  it("e-mail de conta não verificada (R-27): não troca a senha nem o nome, apaga a que estava guardada e manda outro link; o anterior deixa de valer", async () => {
    const first = await signup(
      { ...SIGNUP, password: "senha de quem cadastrou antes" },
      "pt-BR",
      NOW,
    );
    const second = await signup(
      { ...SIGNUP, password: "senha da dona do e-mail", displayName: "Ana Souza" },
      "es",
      after(5 * MIN),
    );

    const [user] = await db.select().from(users);
    // O nome e a língua são os do primeiro cadastro, e nenhuma das duas senhas ficou: a nova nunca entra, e a
    // antiga pode ser de quem cadastrou o e-mail alheio.
    expect(user).toMatchObject({
      displayName: "Ana",
      locale: "pt-BR",
      emailVerifiedAt: null,
      passwordHash: null,
    });
    expect(await db.select().from(users)).toHaveLength(1);
    // O e-mail novo sai na língua de quem cadastrou agora.
    expect(second.mails).toHaveLength(1);

    await expectError(
      verifyEmailToken(tokenIn(first.mails[0]!), undefined, [], after(6 * MIN)),
      400,
      "TOKEN_INVALID",
    );
    const signedIn = await verifyEmailToken(
      tokenIn(second.mails[0]!),
      undefined,
      [],
      after(6 * MIN),
    );
    expect(signedIn.sessionToken).toMatch(/^[0-9a-zA-Z]{24}$/);
  });

  it("R-27, o cadastro antecipado: quem cadastrou o e-mail da vítima antes dela não entra na conta depois que ela confirma", async () => {
    await signup(
      { ...SIGNUP, password: "senha do atacante", displayName: "Atacante" },
      "pt-BR",
      NOW,
    );
    const victim = await signup(
      { ...SIGNUP, password: "senha da vítima", displayName: "Vítima" },
      "pt-BR",
      after(10 * MIN),
    );
    await verifyEmailToken(tokenIn(victim.mails[0]!), undefined, [], after(11 * MIN));

    await expectError(
      login({ email: SIGNUP.email, password: "senha do atacante" }, [], after(12 * MIN)),
      401,
      "INVALID_CREDENTIALS",
    );
    // O custo da regra: a senha que a vítima digitou também não vale; ela define uma na Conta ou em "esqueci a senha".
    await expectError(
      login({ email: SIGNUP.email, password: "senha da vítima" }, [], after(12 * MIN)),
      401,
      "INVALID_CREDENTIALS",
    );
  });

  it("R-27, o caminho inverso: quem cadastra o mesmo e-mail logo depois da vítima, antes de ela confirmar, não fica com a conta", async () => {
    await signup({ ...SIGNUP, password: "senha da vítima" }, "pt-BR", NOW);
    const attacker = await signup(
      { ...SIGNUP, password: "senha do atacante", displayName: "Atacante" },
      "pt-BR",
      after(1 * MIN),
    );
    // A vítima clica no último e-mail que recebeu, que é o do atacante.
    await verifyEmailToken(tokenIn(attacker.mails[0]!), undefined, [], after(2 * MIN));

    await expectError(
      login({ email: SIGNUP.email, password: "senha do atacante" }, [], after(3 * MIN)),
      401,
      "INVALID_CREDENTIALS",
    );
    expect((await db.select().from(users))[0]).toMatchObject({ displayName: "Ana" });
  });

  it("R-27: cadastrar de novo com a mesma senha (quem não viu o e-mail) não mexe em nada, e a senha continua valendo", async () => {
    const first = await signup(SIGNUP, "pt-BR", NOW);
    const [before] = await db.select().from(users);
    const second = await signup({ ...SIGNUP, displayName: "Outro nome" }, "pt-BR", after(5 * MIN));

    const [user] = await db.select().from(users);
    expect(user!.passwordHash).toBe(before!.passwordHash);
    expect(user!.displayName).toBe("Ana");
    await expectError(
      verifyEmailToken(tokenIn(first.mails[0]!), undefined, [], after(6 * MIN)),
      400,
      "TOKEN_INVALID",
    );
    await verifyEmailToken(tokenIn(second.mails[0]!), undefined, [], after(6 * MIN));
    expect(
      (await login({ email: SIGNUP.email, password: PASSWORD }, [], after(7 * MIN))).sessionToken,
    ).toMatch(/^[0-9a-zA-Z]{24}$/);
  });

  it("no máximo 3 e-mails de verificação por hora para a mesma conta; passada a hora, volta a mandar", async () => {
    const sent: number[] = [];
    for (const minutes of [0, 5, 10, 15, 20]) {
      const { mails } = await signup(SIGNUP, "pt-BR", after(minutes * MIN));
      sent.push(mails.length);
    }
    expect(sent).toEqual([1, 1, 1, 0, 0]); // a resposta é a mesma; só o e-mail não sai
    const { mails } = await signup(SIGNUP, "pt-BR", after(HOUR + 1 * MIN));
    expect(mails).toHaveLength(1);
  });

  it("o mesmo para o aviso “já tem conta”: 3 por hora", async () => {
    await verifiedUser();
    const sent: number[] = [];
    for (let i = 0; i < 5; i++)
      sent.push((await signup(SIGNUP, "pt-BR", after(i * MIN))).mails.length);
    expect(sent).toEqual([1, 1, 1, 0, 0]);
  });

  it("dois cadastros do mesmo e-mail ao mesmo tempo dão uma conta só, sem erro", async () => {
    const results = await Promise.all([
      signup(SIGNUP, "pt-BR", NOW),
      signup({ ...SIGNUP, displayName: "Outra" }, "pt-BR", NOW),
      signup(SIGNUP, "pt-BR", NOW),
    ]);
    expect(await db.select().from(users)).toHaveLength(1);
    expect(results.every((r) => Array.isArray(r.mails))).toBe(true);
  });
});

describe("verifyEmailToken", () => {
  async function pending() {
    const { mails } = await signup({ ...SIGNUP, next: undefined }, "pt-BR", NOW);
    const [user] = await db.select().from(users);
    return { token: tokenIn(mails[0]!), user: user! };
  }

  it("confirma o e-mail e abre uma sessão", async () => {
    const { token, user } = await pending();
    const signedIn = await verifyEmailToken(token, undefined, [], after(MIN));
    expect(signedIn.next).toBe("/conta");
    expect((await usersRepo.findById(db, user.id))!.emailVerifiedAt).toEqual(after(MIN));
    const found = await resolveSession(db, signedIn.sessionToken, after(MIN));
    expect(found?.user.id).toBe(user.id);
  });

  it("o token vale uma vez só", async () => {
    const { token } = await pending();
    await verifyEmailToken(token, undefined, [], after(MIN));
    await expectError(verifyEmailToken(token, undefined, [], after(2 * MIN)), 400, "TOKEN_INVALID");
  });

  it("vencido (24 horas), desconhecido ou fora da forma: o mesmo TOKEN_INVALID", async () => {
    const { token } = await pending();
    await expectError(
      verifyEmailToken(token, undefined, [], after(24 * HOUR)),
      400,
      "TOKEN_INVALID",
    );
    await expectError(verifyEmailToken(newToken(), undefined, [], NOW), 400, "TOKEN_INVALID");
    for (const bad of ["", "curto", "x".repeat(25), "' or 1=1 --"]) {
      await expectError(verifyEmailToken(bad, undefined, [], NOW), 400, "TOKEN_INVALID");
    }
    // O vencido não foi gasto por engano: um pouco antes das 24 horas ainda vale.
    await verifyEmailToken(token, undefined, [], after(24 * HOUR - 1));
  });

  it("um token de nova senha não serve para verificar", async () => {
    const user = await verifiedUser();
    const { mails } = await requestPasswordReset("ana@exemplo.com", NOW);
    expect(user.id).toBeTruthy();
    await expectError(
      verifyEmailToken(tokenIn(mails[0]!), undefined, [], after(MIN)),
      400,
      "TOKEN_INVALID",
    );
  });

  it("dois cliques ao mesmo tempo: um abre a sessão, o outro recebe TOKEN_INVALID", async () => {
    const { token } = await pending();
    const results = await Promise.allSettled([
      verifyEmailToken(token, undefined, [], after(MIN)),
      verifyEmailToken(token, undefined, [], after(MIN)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: "TOKEN_INVALID" });
    expect(await db.select().from(sessions)).toHaveLength(1);
  });

  it("o `next` sai pelo `safeNextPath`", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    for (const [next, expected] of [
      ["/c/abc", "/c/abc"],
      [undefined, "/conta"],
      ["//mal.com", "/conta"],
      ["https://mal.com", "/conta"],
    ] as const) {
      // Um token novo para cada tentativa, para cada `next` ter o seu.
      const token = newToken();
      await db.insert(emailTokens).values({
        userId: user.id,
        kind: "verify",
        tokenHash: hashToken(token),
        expiresAt: after(30 * HOUR),
        createdAt: NOW,
      });
      expect((await verifyEmailToken(token, next, [], NOW)).next).toBe(expected);
    }
  });

  it("anexa à conta os convites que o aparelho resgatou sem conta, e só esses", async () => {
    const { token, user } = await pending();
    const playlist = await seedPlaylist({ audience: "invite" });
    const mine = newToken();
    const others = newToken();
    const alreadyTaken = newToken();
    const stranger = await verifiedUser("bia@exemplo.com");
    const claimed = (code: string, claimToken: string, over = {}) =>
      db
        .insert(invites)
        .values({
          playlistId: playlist.id,
          code,
          status: "claimed",
          claimedAt: NOW,
          claimTokenHash: hashToken(claimToken),
          ...over,
        })
        .returning()
        .then((rows) => rows[0]!);
    const a = await claimed(newToken(), mine);
    const b = await claimed(newToken(), others); // outro aparelho: não está nos cookies deste
    const c = await claimed(newToken(), alreadyTaken, { claimedUserId: stranger.id }); // já é de outra conta
    const revoked = await claimed(newToken(), newToken(), { status: "revoked" });

    await verifyEmailToken(
      token,
      undefined,
      [mine, alreadyTaken, "lixo", "x".repeat(24 + 1)],
      after(MIN),
    );

    const owner = async (id: string) =>
      (await db.select().from(invites).where(eq(invites.id, id)))[0]!.claimedUserId;
    expect(await owner(a.id)).toBe(user.id);
    expect(await owner(b.id)).toBeNull();
    expect(await owner(c.id)).toBe(stranger.id); // nunca muda de dono por aqui
    expect(await owner(revoked.id)).toBeNull();
  });
});

describe("login", () => {
  it("senha certa: abre uma sessão nova e segue para o `next` seguro", async () => {
    const user = await verifiedUser();
    const a = await login(
      { email: "ana@exemplo.com", password: PASSWORD, next: "/p/doze" },
      [],
      NOW,
    );
    const b = await login({ email: "ana@exemplo.com", password: PASSWORD }, [], NOW);
    expect(a.next).toBe("/p/doze");
    expect(b.next).toBe("/conta");
    expect(a.sessionToken).not.toBe(b.sessionToken); // sempre um token novo
    expect((await resolveSession(db, a.sessionToken, NOW))?.user.id).toBe(user.id);
  });

  it("o e-mail é normalizado: maiúsculas e espaços não importam", async () => {
    await verifiedUser();
    await login({ email: "  ANA@Exemplo.COM ", password: PASSWORD }, [], NOW);
  });

  it("senha errada, e-mail que não existe, e-mail sem forma e conta sem senha: o mesmo erro", async () => {
    await verifiedUser();
    await usersRepo.insert(db, {
      email: "goog@exemplo.com",
      displayName: "G",
      emailVerifiedAt: NOW,
    }); // só Google
    const errors = await Promise.all(
      [
        { email: "ana@exemplo.com", password: "senha errada" },
        { email: "ninguem@exemplo.com", password: PASSWORD },
        { email: "isto não é e-mail", password: PASSWORD },
        { email: "goog@exemplo.com", password: PASSWORD },
      ].map((input) => expectError(login(input, [], NOW), 401, "INVALID_CREDENTIALS")),
    );
    expect(new Set(errors.map((e) => e.message)).size).toBe(1);
    expect(new Set(errors.map((e) => JSON.stringify(e.details))).size).toBe(1);
  });

  it("senha certa com o e-mail ainda não verificado: EMAIL_UNVERIFIED; com a errada, o erro de sempre", async () => {
    await signup(SIGNUP, "pt-BR", NOW);
    await expectError(
      login({ email: SIGNUP.email, password: PASSWORD }, [], NOW),
      403,
      "EMAIL_UNVERIFIED",
    );
    await expectError(
      login({ email: SIGNUP.email, password: "errada!!" }, [], NOW),
      401,
      "INVALID_CREDENTIALS",
    );
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("10 senhas erradas seguidas travam a conta por 15 minutos, mesmo para a senha certa", async () => {
    const user = await verifiedUser();
    for (let i = 1; i <= 9; i++) {
      await expectError(
        login({ email: user.email!, password: `errada ${i}` }, [], after(i * 1000)),
        401,
        "INVALID_CREDENTIALS",
      );
    }
    expect((await usersRepo.findById(db, user.id))!.failedLoginCount).toBe(9);

    const tenthAt = after(10_000);
    await expectError(
      login({ email: user.email!, password: "errada 10" }, [], tenthAt),
      401,
      "INVALID_CREDENTIALS",
    );
    const locked = (await usersRepo.findById(db, user.id))!;
    expect(locked.failedLoginCount).toBe(0); // zera ao travar
    expect(locked.lockedUntil).toEqual(new Date(tenthAt.getTime() + LOCK_MS));

    const error = await expectError(
      login({ email: user.email!, password: PASSWORD }, [], after(20_000)),
      429,
      "ACCOUNT_LOCKED",
    );
    expect(error.headers).toEqual({ "Retry-After": String(15 * 60 - 10) });
    expect(error.message).toContain("15 min");
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("a trava vence sozinha, e o contador começa do zero", async () => {
    const user = await verifiedUser();
    for (let i = 0; i < 10; i++) {
      await login({ email: user.email!, password: "errada" }, [], NOW).catch(() => undefined);
    }
    await expectError(
      login({ email: user.email!, password: PASSWORD }, [], after(LOCK_MS - 1000)),
      429,
      "ACCOUNT_LOCKED",
    );

    const ok = await login({ email: user.email!, password: PASSWORD }, [], after(LOCK_MS));
    expect(ok.sessionToken).toBeTruthy();
    const row = (await usersRepo.findById(db, user.id))!;
    expect(row).toMatchObject({ failedLoginCount: 0, lockedUntil: null });
  });

  it("uma senha certa zera o contador: 9 erros, 1 acerto e mais 9 erros não travam", async () => {
    const user = await verifiedUser();
    const wrong = () =>
      login({ email: user.email!, password: "errada" }, [], NOW).catch(() => undefined);
    for (let i = 0; i < 9; i++) await wrong();
    await login({ email: user.email!, password: PASSWORD }, [], NOW);
    expect((await usersRepo.findById(db, user.id))!.failedLoginCount).toBe(0);
    for (let i = 0; i < 9; i++) await wrong();
    expect((await usersRepo.findById(db, user.id))!.lockedUntil).toBeNull();
    await login({ email: user.email!, password: PASSWORD }, [], NOW);
  });

  it("tentativas ao mesmo tempo contam todas: 12 erradas em paralelo travam a conta", async () => {
    const user = await verifiedUser();
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, () => login({ email: user.email!, password: "errada" }, [], NOW)),
    );
    expect(results.every((r) => r.status === "rejected")).toBe(true);
    const codes = results.map((r) => (r as PromiseRejectedResult).reason.code);
    expect(codes.filter((c) => c === "INVALID_CREDENTIALS")).toHaveLength(10);
    expect(codes.filter((c) => c === "ACCOUNT_LOCKED")).toHaveLength(2);
    expect((await usersRepo.findById(db, user.id))!.lockedUntil).toEqual(
      new Date(NOW.getTime() + LOCK_MS),
    );
  });

  it("anexa os convites do aparelho ao entrar", async () => {
    const user = await verifiedUser();
    const playlist = await seedPlaylist({ audience: "invite" });
    const deviceToken = newToken();
    const [invite] = await db
      .insert(invites)
      .values({
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimTokenHash: hashToken(deviceToken),
      })
      .returning();
    await login({ email: user.email!, password: PASSWORD }, [deviceToken], NOW);
    expect(
      (await db.select().from(invites).where(eq(invites.id, invite!.id)))[0]!.claimedUserId,
    ).toBe(user.id);
  });

  it("uma senha errada não anexa nem abre nada", async () => {
    const user = await verifiedUser();
    const playlist = await seedPlaylist({ audience: "invite" });
    const deviceToken = newToken();
    const [invite] = await db
      .insert(invites)
      .values({
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimTokenHash: hashToken(deviceToken),
      })
      .returning();
    await login({ email: user.email!, password: "errada!!" }, [deviceToken], NOW).catch(
      () => undefined,
    );
    expect(
      (await db.select().from(invites).where(eq(invites.id, invite!.id)))[0]!.claimedUserId,
    ).toBeNull();
    expect(await db.select().from(sessions)).toHaveLength(0);
  });
});

describe("requestPasswordReset", () => {
  it("conta com senha: manda o link de 1 hora", async () => {
    const user = await verifiedUser();
    const { mails } = await requestPasswordReset("ana@exemplo.com", NOW);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe("Nova senha no Sereno");
    expect(linkIn(mails[0]!).pathname).toBe("/redefinir-senha");
    const [row] = await allTokens(user.id);
    expect(row).toMatchObject({ kind: "reset", tokenHash: hashToken(tokenIn(mails[0]!)) });
    expect(row!.expiresAt).toEqual(after(HOUR));
  });

  it("conta sem senha (só Google) e conta não verificada também recebem; e-mail desconhecido, não", async () => {
    await usersRepo.insert(db, {
      email: "goog@exemplo.com",
      displayName: "G",
      emailVerifiedAt: NOW,
    });
    await signup({ ...SIGNUP, email: "novo@exemplo.com" }, "pt-BR", NOW);
    expect((await requestPasswordReset("goog@exemplo.com", NOW)).mails).toHaveLength(1);
    expect((await requestPasswordReset("novo@exemplo.com", NOW)).mails).toHaveLength(1);
    expect((await requestPasswordReset("ninguem@exemplo.com", NOW)).mails).toHaveLength(0);
  });

  it("no máximo 3 por hora; pedir outro invalida o anterior", async () => {
    await verifiedUser();
    const links: string[] = [];
    const sent: number[] = [];
    for (let i = 0; i < 4; i++) {
      const { mails } = await requestPasswordReset("ana@exemplo.com", after(i * MIN));
      sent.push(mails.length);
      if (mails[0]) links.push(tokenIn(mails[0]));
    }
    expect(sent).toEqual([1, 1, 1, 0]);
    // Só o último link vale.
    await expectError(
      resetPasswordWithToken({ token: links[0]!, password: "senha nova 123" }, [], after(5 * MIN)),
      400,
      "TOKEN_INVALID",
    );
    await resetPasswordWithToken(
      { token: links[2]!, password: "senha nova 123" },
      [],
      after(5 * MIN),
    );
  });
});

describe("resetPasswordWithToken", () => {
  async function requested(email = "ana@exemplo.com") {
    const { mails } = await requestPasswordReset(email, NOW);
    return tokenIn(mails[0]!);
  }

  it("grava a senha nova: a antiga deixa de entrar e a nova entra", async () => {
    await verifiedUser();
    const token = await requested();
    const signedIn = await resetPasswordWithToken(
      { token, password: "uma senha novinha" },
      [],
      after(MIN),
    );
    expect(signedIn.next).toBe("/conta");
    await expectError(
      login({ email: "ana@exemplo.com", password: PASSWORD }, [], after(2 * MIN)),
      401,
      "INVALID_CREDENTIALS",
    );
    await login({ email: "ana@exemplo.com", password: "uma senha novinha" }, [], after(2 * MIN));
  });

  it("derruba todas as sessões da conta e abre uma só, nova", async () => {
    const user = await verifiedUser();
    const a = await login({ email: user.email!, password: PASSWORD }, [], NOW);
    const b = await login({ email: user.email!, password: PASSWORD }, [], NOW);
    const bia = await verifiedUser("bia@exemplo.com");
    const biaSession = await login({ email: bia.email!, password: PASSWORD }, [], NOW);

    const token = await requested();
    const fresh = await resetPasswordWithToken(
      { token, password: "uma senha novinha" },
      [],
      after(MIN),
    );

    expect(await resolveSession(db, a.sessionToken, after(MIN))).toBeNull();
    expect(await resolveSession(db, b.sessionToken, after(MIN))).toBeNull();
    expect((await resolveSession(db, fresh.sessionToken, after(MIN)))?.user.id).toBe(user.id);
    expect(await resolveSession(db, biaSession.sessionToken, after(MIN))).not.toBeNull(); // outra conta não cai
  });

  it("o link prova o e-mail: conta não verificada passa a verificada; a trava é zerada", async () => {
    await signup(SIGNUP, "pt-BR", NOW);
    const user = (await db.select().from(users))[0]!;
    await usersRepo.update(db, user.id, { failedLoginCount: 4, lockedUntil: after(10 * MIN) }, NOW);
    const token = await requested(SIGNUP.email);
    await resetPasswordWithToken({ token, password: "uma senha novinha" }, [], after(MIN));
    expect(await usersRepo.findById(db, user.id)).toMatchObject({
      emailVerifiedAt: after(MIN),
      failedLoginCount: 0,
      lockedUntil: null,
    });
    await login({ email: SIGNUP.email, password: "uma senha novinha" }, [], after(2 * MIN));
  });

  it("o link de verificação que ainda estava pendente deixa de valer: a senha nova é a que vale", async () => {
    const { mails } = await signup(SIGNUP, "pt-BR", NOW);
    const pendingVerification = tokenIn(mails[0]!);
    const resetToken = await requested(SIGNUP.email);
    await resetPasswordWithToken(
      { token: resetToken, password: "uma senha novinha" },
      [],
      after(MIN),
    );
    await expectError(
      verifyEmailToken(pendingVerification, undefined, [], after(2 * MIN)),
      400,
      "TOKEN_INVALID",
    );
  });

  it("os outros links de nova senha também deixam de valer", async () => {
    await verifiedUser();
    const first = await requested();
    const second = tokenIn((await requestPasswordReset("ana@exemplo.com", after(MIN))).mails[0]!);
    // O segundo pedido já invalidou o primeiro; o que sobra é gastar o segundo e ver que nada mais vale.
    await resetPasswordWithToken(
      { token: second, password: "uma senha novinha" },
      [],
      after(2 * MIN),
    );
    await expectError(
      resetPasswordWithToken({ token: first, password: "outra senha nova!" }, [], after(3 * MIN)),
      400,
      "TOKEN_INVALID",
    );
  });

  it("um token de verificação não serve para trocar a senha", async () => {
    const { mails } = await signup(SIGNUP, "pt-BR", NOW);
    await expectError(
      resetPasswordWithToken(
        { token: tokenIn(mails[0]!), password: "uma senha novinha" },
        [],
        after(MIN),
      ),
      400,
      "TOKEN_INVALID",
    );
  });

  it("usado, vencido (1 hora), desconhecido ou fora da forma: o mesmo TOKEN_INVALID", async () => {
    await verifiedUser();
    const token = await requested();
    await expectError(
      resetPasswordWithToken({ token, password: "uma senha novinha" }, [], after(HOUR)),
      400,
      "TOKEN_INVALID",
    );
    await expectError(
      resetPasswordWithToken({ token: newToken(), password: "uma senha novinha" }, [], NOW),
      400,
      "TOKEN_INVALID",
    );
    await expectError(
      resetPasswordWithToken({ token: "curto", password: "uma senha novinha" }, [], NOW),
      400,
      "TOKEN_INVALID",
    );
    await resetPasswordWithToken({ token, password: "uma senha novinha" }, [], after(HOUR - 1));
    await expectError(
      resetPasswordWithToken({ token, password: "outra senha nova!" }, [], after(HOUR - 1)),
      400,
      "TOKEN_INVALID",
    );
  });
});

describe("resendVerification", () => {
  it("manda para conta não verificada; para verificada ou desconhecida, nada", async () => {
    await signup(SIGNUP, "pt-BR", NOW);
    await verifiedUser("bia@exemplo.com");
    const mine = await resendVerification(SIGNUP.email, undefined, after(MIN));
    expect(mine.mails).toHaveLength(1);
    expect(linkIn(mine.mails[0]!).pathname).toBe("/verificar-email");
    expect((await resendVerification("bia@exemplo.com", undefined, after(MIN))).mails).toHaveLength(
      0,
    );
    expect(
      (await resendVerification("ninguem@exemplo.com", undefined, after(MIN))).mails,
    ).toHaveLength(0);
  });

  it("no máximo 3 por hora, contando o do cadastro", async () => {
    await signup(SIGNUP, "pt-BR", NOW);
    const sent: number[] = [];
    for (let i = 1; i <= 4; i++)
      sent.push((await resendVerification(SIGNUP.email, undefined, after(i * MIN))).mails.length);
    expect(sent).toEqual([1, 1, 0, 0]);
  });
});

describe("attachClaims", () => {
  async function claimedInvite(
    deviceToken: string,
    over: Partial<typeof invites.$inferInsert> = {},
  ) {
    const playlist = await seedPlaylist({ audience: "invite" });
    const [row] = await db
      .insert(invites)
      .values({
        playlistId: playlist.id,
        code: newToken(),
        status: "claimed",
        claimedAt: NOW,
        claimTokenHash: hashToken(deviceToken),
        ...over,
      })
      .returning();
    return row!;
  }
  const ownerOf = async (id: string) =>
    (await db.select().from(invites).where(eq(invites.id, id)))[0]!.claimedUserId;

  it("passa para a conta o convite do aparelho e conta quantos", async () => {
    const user = await verifiedUser();
    const t1 = newToken();
    const t2 = newToken();
    const i1 = await claimedInvite(t1);
    const i2 = await claimedInvite(t2);
    expect(await attachClaims(db, user.id, [t1, t2, t1], NOW)).toBe(2);
    expect(await ownerOf(i1.id)).toBe(user.id);
    expect(await ownerOf(i2.id)).toBe(user.id);
    expect(await attachClaims(db, user.id, [t1, t2], NOW)).toBe(0); // já são dela
  });

  it("nunca tira um convite de outra conta", async () => {
    const ana = await verifiedUser();
    const bia = await verifiedUser("bia@exemplo.com");
    const token = newToken();
    const invite = await claimedInvite(token, { claimedUserId: ana.id });
    expect(await attachClaims(db, bia.id, [token], NOW)).toBe(0);
    expect(await ownerOf(invite.id)).toBe(ana.id);
  });

  it("só anexa convite resgatado: pendente e revogado ficam como estão", async () => {
    const user = await verifiedUser();
    const pendingToken = newToken();
    const revokedToken = newToken();
    const pending = await claimedInvite(pendingToken, { status: "pending", claimedAt: null });
    const revoked = await claimedInvite(revokedToken, { status: "revoked" });
    expect(await attachClaims(db, user.id, [pendingToken, revokedToken], NOW)).toBe(0);
    expect(await ownerOf(pending.id)).toBeNull();
    expect(await ownerOf(revoked.id)).toBeNull();
  });

  it("ignora o que não tem a forma de um token antes de contar: o 200º token de verdade ainda entra", async () => {
    const user = await verifiedUser();
    const last = newToken();
    const invite = await claimedInvite(last);
    const garbage = ["", "curto", "' or 1=1 --"];
    const filler = Array.from({ length: 199 }, () => newToken());
    // 3 lixos + 199 tokens + o último: o último é o 200º token de verdade, mesmo sendo o 203º item.
    expect(await attachClaims(db, user.id, [...garbage, ...filler, last], NOW)).toBe(1);
    expect(await ownerOf(invite.id)).toBe(user.id);
  });

  it("olha no máximo 200 tokens: o 201º fica de fora", async () => {
    const user = await verifiedUser();
    const late = newToken();
    const invite = await claimedInvite(late);
    const filler = Array.from({ length: 200 }, () => newToken());
    expect(await attachClaims(db, user.id, [...filler, late], NOW)).toBe(0);
    expect(await ownerOf(invite.id)).toBeNull();
    expect(await attachClaims(db, user.id, [late], NOW)).toBe(1);
  });
});
