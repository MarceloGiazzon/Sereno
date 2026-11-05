import { describe, expect, it } from "vitest";
import { db } from "../db/client";
import * as emailTokensRepo from "./email-tokens";
import * as identitiesRepo from "./identities";
import * as usersRepo from "./users";

const T0 = new Date("2026-12-01T12:00:00Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(T0.getTime() + hours * HOUR);

describe("users", () => {
  it("o e-mail é único; contas sem e-mail podem ser várias", async () => {
    await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    await expect(usersRepo.insert(db, { email: "ana@exemplo.com" })).rejects.toThrow();
    await usersRepo.insert(db, { displayName: "Sem e-mail 1" });
    await usersRepo.insert(db, { displayName: "Sem e-mail 2" });
  });

  it("acha por id e por e-mail; update mexe em updatedAt; remove apaga", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    expect((await usersRepo.findByEmail(db, "ana@exemplo.com"))?.id).toBe(user.id);
    expect(await usersRepo.findByEmail(db, "outra@exemplo.com")).toBeUndefined();
    const updated = await usersRepo.update(db, user.id, { displayName: "Ana Souza" }, at(5));
    expect(updated).toMatchObject({ displayName: "Ana Souza", email: "ana@exemplo.com" });
    expect(updated!.updatedAt).toEqual(at(5));
    expect(await usersRepo.remove(db, user.id)).toBe(true);
    expect(await usersRepo.remove(db, user.id)).toBe(false);
    expect(await usersRepo.findById(db, user.id)).toBeUndefined();
  });

  it("lockById e lockByEmail leem a linha dentro de uma transação", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
    await db.transaction(async (tx) => {
      expect((await usersRepo.lockById(tx, user.id))?.id).toBe(user.id);
      expect((await usersRepo.lockByEmail(tx, "ana@exemplo.com"))?.id).toBe(user.id);
      expect(await usersRepo.lockByEmail(tx, "x@exemplo.com")).toBeUndefined();
    });
  });
});

describe("identities", () => {
  it("uma identidade do provedor é de uma conta só, e cada conta tem uma por provedor", async () => {
    const ana = await usersRepo.insert(db, { displayName: "Ana" });
    const bia = await usersRepo.insert(db, { displayName: "Bia" });
    await identitiesRepo.insert(db, { userId: ana.id, provider: "google", providerUserId: "g-1" });
    await expect(
      identitiesRepo.insert(db, { userId: bia.id, provider: "google", providerUserId: "g-1" }),
    ).rejects.toThrow(); // o mesmo Google em duas contas
    await expect(
      identitiesRepo.insert(db, { userId: ana.id, provider: "google", providerUserId: "g-2" }),
    ).rejects.toThrow(); // dois Google na mesma conta
    // O mesmo id em outro provedor é outra identidade.
    await identitiesRepo.insert(db, {
      userId: bia.id,
      provider: "facebook",
      providerUserId: "g-1",
    });
  });

  it("acha, lista e desliga", async () => {
    const ana = await usersRepo.insert(db, { displayName: "Ana" });
    await identitiesRepo.insert(db, {
      userId: ana.id,
      provider: "google",
      providerUserId: "g-1",
      email: "ana@gmail.com",
    });
    await identitiesRepo.insert(db, {
      userId: ana.id,
      provider: "facebook",
      providerUserId: "f-1",
    });
    expect((await identitiesRepo.findByProvider(db, "google", "g-1"))?.userId).toBe(ana.id);
    expect(await identitiesRepo.findByProvider(db, "google", "f-1")).toBeUndefined();
    expect((await identitiesRepo.listByUser(db, ana.id)).map((i) => i.provider).sort()).toEqual([
      "facebook",
      "google",
    ]);
    expect(await identitiesRepo.remove(db, ana.id, "google")).toBe(true);
    expect(await identitiesRepo.remove(db, ana.id, "google")).toBe(false);
    expect(await identitiesRepo.listByUser(db, ana.id)).toHaveLength(1);
  });

  it("apagar a conta apaga as identidades", async () => {
    const ana = await usersRepo.insert(db, { displayName: "Ana" });
    await identitiesRepo.insert(db, { userId: ana.id, provider: "google", providerUserId: "g-1" });
    await usersRepo.remove(db, ana.id);
    expect(await identitiesRepo.findByProvider(db, "google", "g-1")).toBeUndefined();
  });
});

describe("email-tokens", () => {
  const token = (userId: string, hash: string, over = {}) =>
    emailTokensRepo.insertToken(db, {
      userId,
      kind: "verify",
      tokenHash: hash,
      expiresAt: at(24),
      createdAt: T0,
      ...over,
    });

  it("gasta o token uma vez só", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    await token(user.id, "h1");
    const first = await emailTokensRepo.consumeToken(db, "h1", "verify", at(1));
    expect(first).toMatchObject({ userId: user.id, usedAt: at(1) });
    expect(await emailTokensRepo.consumeToken(db, "h1", "verify", at(2))).toBeUndefined();
  });

  it("dois cliques ao mesmo tempo: um ganha, o outro não", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    await token(user.id, "h1");
    const results = await Promise.all([
      emailTokensRepo.consumeToken(db, "h1", "verify", at(1)),
      emailTokensRepo.consumeToken(db, "h1", "verify", at(1)),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("vencido, de outro tipo ou desconhecido não vale", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    await token(user.id, "h1");
    expect(await emailTokensRepo.consumeToken(db, "h1", "verify", at(24))).toBeUndefined(); // no instante do vencimento
    expect(await emailTokensRepo.consumeToken(db, "h1", "reset", at(1))).toBeUndefined();
    expect(await emailTokensRepo.consumeToken(db, "nenhum", "verify", at(1))).toBeUndefined();
    expect(await emailTokensRepo.consumeToken(db, "h1", "verify", at(23))).toBeDefined(); // um pouco antes ainda vale
  });

  it("pedir um novo invalida os anteriores do mesmo tipo, e só deles", async () => {
    const ana = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    const bia = await usersRepo.insert(db, { email: "bia@exemplo.com" });
    await token(ana.id, "antigo");
    await token(ana.id, "reset-ana", { kind: "reset" });
    await token(bia.id, "da-bia");
    await emailTokensRepo.invalidateUnused(db, ana.id, "verify", at(1));
    expect(await emailTokensRepo.consumeToken(db, "antigo", "verify", at(2))).toBeUndefined();
    expect(await emailTokensRepo.consumeToken(db, "reset-ana", "reset", at(2))).toBeDefined();
    expect(await emailTokensRepo.consumeToken(db, "da-bia", "verify", at(2))).toBeDefined();
  });

  it("countRecent conta os pedidos do tipo desde o instante, usados ou não", async () => {
    const user = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    await token(user.id, "a", { createdAt: at(-3) });
    await token(user.id, "b", { createdAt: at(-0.5) });
    await token(user.id, "c", { createdAt: at(-0.2) });
    await token(user.id, "d", { createdAt: at(-0.1), kind: "reset" });
    await emailTokensRepo.consumeToken(db, "c", "verify", at(0)); // gastar não tira da conta
    expect(await emailTokensRepo.countRecent(db, user.id, "verify", at(-1))).toBe(2);
    expect(await emailTokensRepo.countRecent(db, user.id, "verify", at(-4))).toBe(3);
    expect(await emailTokensRepo.countRecent(db, user.id, "reset", at(-1))).toBe(1);
  });

  it("removeAllForUser apaga os da conta; apagar a conta também", async () => {
    const ana = await usersRepo.insert(db, { email: "ana@exemplo.com" });
    const bia = await usersRepo.insert(db, { email: "bia@exemplo.com" });
    await token(ana.id, "a1");
    await token(bia.id, "b1");
    await emailTokensRepo.removeAllForUser(db, ana.id);
    expect(await emailTokensRepo.consumeToken(db, "a1", "verify", at(1))).toBeUndefined();
    await usersRepo.remove(db, bia.id);
    expect(await emailTokensRepo.consumeToken(db, "b1", "verify", at(1))).toBeUndefined();
  });
});
