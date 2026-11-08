import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { OAuthProfile } from "../auth/oauth";
import { db } from "../db/client";
import { authIdentities, emailTokens, sessions, users } from "../db/schema";

// As corridas de `accounts.ts` sem depender da sorte. Em cada uma, a primeira leitura "não vê" o que outra requisição
// igual acabou de gravar (devolve `undefined` uma vez) e a escrita seguinte bate na unicidade do banco; o serviço
// desfaz a transação inteira e tenta de novo, e a segunda vez enxerga tudo. O que se confere é o resultado dessa
// segunda vez e que nada da primeira, abortada, ficou para trás (conta órfã, senha apagada, e-mail trocado).
const stale = vi.hoisted(() => ({ identityMisses: 0, emailMisses: 0 }));

vi.mock("../repos/identities", async (importOriginal) => {
  const original = await importOriginal<typeof import("../repos/identities")>();
  return {
    ...original,
    findByProvider: async (...args: Parameters<typeof original.findByProvider>) => {
      if (stale.identityMisses > 0) {
        stale.identityMisses -= 1;
        return undefined;
      }
      return original.findByProvider(...args);
    },
  };
});
vi.mock("../repos/users", async (importOriginal) => {
  const original = await importOriginal<typeof import("../repos/users")>();
  return {
    ...original,
    lockByEmail: async (...args: Parameters<typeof original.lockByEmail>) => {
      if (stale.emailMisses > 0) {
        stale.emailMisses -= 1;
        return undefined;
      }
      return original.lockByEmail(...args);
    },
  };
});

import * as identitiesRepo from "../repos/identities";
import * as usersRepo from "../repos/users";
import { addEmail, linkIdentity, signInWithProfile, signup } from "./accounts";

const NOW = new Date("2026-12-01T12:00:00Z");
const EMAIL = "ana@exemplo.com";
const CONTEXT = { locale: "pt-BR", claimTokens: [], next: undefined } as const;
const profile = (over: Partial<OAuthProfile> = {}): OAuthProfile => ({
  providerUserId: "g-1",
  email: EMAIL,
  emailVerified: true,
  name: "Ana Souza",
  ...over,
});

const allUsers = () => db.select().from(users);
const identitiesOf = (userId: string) =>
  db.select().from(authIdentities).where(eq(authIdentities.userId, userId));
const userRow = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0]!;

async function withIdentity(
  provider: "google" | "facebook",
  providerUserId: string,
  over: Partial<typeof users.$inferInsert> = {},
) {
  const user = await usersRepo.insert(db, { displayName: "Ana", ...over });
  await identitiesRepo.insert(db, {
    userId: user.id,
    provider,
    providerUserId,
    email: over.email ?? null,
    createdAt: NOW,
  });
  return user;
}

describe("signInWithProfile: perde a corrida na identidade", () => {
  it("Facebook sem e-mail: a conta que ia nascer é desfeita e a pessoa entra na que já existe", async () => {
    const existing = await withIdentity("facebook", "fb-1");
    stale.identityMisses = 1;

    const outcome = await signInWithProfile(
      "facebook",
      profile({ providerUserId: "fb-1", email: null, emailVerified: false }),
      CONTEXT,
      NOW,
    );

    expect(outcome.kind).toBe("ok");
    expect(stale.identityMisses).toBe(0);
    // Nenhuma conta órfã da primeira tentativa, e a sessão é da conta que já existia.
    expect((await allUsers()).map((user) => user.id)).toEqual([existing.id]);
    expect((await db.select().from(sessions)).map((session) => session.userId)).toEqual([
      existing.id,
    ]);
    expect(await db.select().from(authIdentities)).toHaveLength(1);
  });

  it("Google com o e-mail da conta: ligar de novo a mesma identidade não duplica nada", async () => {
    const existing = await withIdentity("google", "g-1", { email: EMAIL, emailVerifiedAt: NOW });
    stale.identityMisses = 1;

    expect((await signInWithProfile("google", profile(), CONTEXT, NOW)).kind).toBe("ok");

    expect(await allUsers()).toHaveLength(1);
    expect(await identitiesOf(existing.id)).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(1);
  });

  it("regra 3 abortada: a senha e os links de e-mail da conta não verificada continuam como estavam", async () => {
    // O estado raro em que a identidade já existe, mas a conta ainda não está verificada: a tentativa que perde a
    // corrida apagaria a senha e os links (regra 3) antes de bater na unicidade. Ao desfazer, nada disso fica.
    const existing = await withIdentity("google", "g-1", {
      email: EMAIL,
      passwordHash: "scrypt$antigo",
    });
    await db.insert(emailTokens).values({
      userId: existing.id,
      kind: "verify",
      tokenHash: "hash-de-verificacao",
      expiresAt: new Date(NOW.getTime() + 3_600_000),
      createdAt: NOW,
    });
    stale.identityMisses = 1;

    expect((await signInWithProfile("google", profile(), CONTEXT, NOW)).kind).toBe("ok");

    const user = await userRow(existing.id);
    expect(user.passwordHash).toBe("scrypt$antigo");
    expect(user.emailVerifiedAt).toBeNull();
    expect(await db.select().from(emailTokens)).toHaveLength(1);
  });

  it("um erro que não é de unicidade não é tentado de novo", async () => {
    // Uma falha que não é de unicidade (aqui, simulada na gravação da identidade) sobe como está, sem segunda tentativa.
    const bad = profile({ providerUserId: "g-9", email: null, emailVerified: false, name: "A" });
    stale.identityMisses = 0;
    await usersRepo.insert(db, { displayName: "X" });
    const spy = vi
      .spyOn(identitiesRepo, "insert")
      .mockRejectedValueOnce(new Error("falha do banco"));
    await expect(signInWithProfile("google", bad, CONTEXT, NOW)).rejects.toThrow("falha do banco");
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
    // A conta que nasceria foi desfeita junto.
    expect(await allUsers()).toHaveLength(1);
  });
});

describe("signup: perde a corrida no e-mail", () => {
  const SIGNUP = { email: EMAIL, password: "uma senha boa", displayName: "Ana Souza" };

  it("o e-mail já é de uma conta verificada: ninguém é criado, a senha não muda e o dono recebe o aviso", async () => {
    const owner = await usersRepo.insert(db, {
      email: EMAIL,
      displayName: "Ana",
      emailVerifiedAt: NOW,
      passwordHash: "scrypt$do-dono",
    });
    stale.emailMisses = 1;

    const { mails } = await signup(SIGNUP, "pt-BR", NOW);

    expect(stale.emailMisses).toBe(0);
    expect(await allUsers()).toHaveLength(1);
    expect((await userRow(owner.id)).passwordHash).toBe("scrypt$do-dono");
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: EMAIL, subject: "Você já tem uma conta no Sereno" });
    expect(await db.select().from(emailTokens)).toMatchObject([
      { userId: owner.id, kind: "reset" },
    ]);
  });

  it("o e-mail é de uma conta ainda não verificada: apaga a senha guardada (R-27), mantém o nome e manda o link de verificação", async () => {
    const owner = await usersRepo.insert(db, {
      email: EMAIL,
      displayName: "Antigo",
      passwordHash: "scrypt$antigo",
    });
    stale.emailMisses = 1;

    const { mails } = await signup(SIGNUP, "pt-BR", NOW);

    expect(await allUsers()).toHaveLength(1);
    const user = await userRow(owner.id);
    expect(user.passwordHash).toBeNull();
    expect(user.displayName).toBe("Antigo");
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: EMAIL, subject: "Confirme seu e-mail no Sereno" });
  });
});

describe("addEmail: perde a corrida no e-mail", () => {
  it("outra conta levou o e-mail no meio: o e-mail não é trocado e o dono recebe o aviso", async () => {
    const asker = await usersRepo.insert(db, { displayName: "Sem e-mail" });
    const owner = await usersRepo.insert(db, {
      email: EMAIL,
      displayName: "Dona",
      emailVerifiedAt: NOW,
    });
    stale.emailMisses = 1;

    const { mails } = await addEmail(asker.id, EMAIL, NOW);

    expect(stale.emailMisses).toBe(0);
    expect((await userRow(asker.id)).email).toBeNull();
    expect(await allUsers()).toHaveLength(2);
    // A resposta é a de sempre; quem recebe o e-mail é a dona do endereço, com um link de nova senha dela.
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: EMAIL, subject: "Você já tem uma conta no Sereno" });
    expect(await db.select().from(emailTokens)).toMatchObject([
      { userId: owner.id, kind: "reset" },
    ]);
  });
});

describe("linkIdentity: perde a corrida para outra conta", () => {
  it("a identidade acabou de ser ligada a outra conta: in-use, e nada é ligado a esta", async () => {
    const mine = await usersRepo.insert(db, { displayName: "Eu" });
    const other = await withIdentity("google", "g-9", { email: "outra@exemplo.com" });
    stale.identityMisses = 1;

    expect(await linkIdentity(mine.id, "google", profile({ providerUserId: "g-9" }), NOW)).toBe(
      "in-use",
    );

    expect(stale.identityMisses).toBe(0);
    expect(await identitiesOf(mine.id)).toHaveLength(0);
    expect(await identitiesOf(other.id)).toHaveLength(1);
  });
});
