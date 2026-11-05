import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../db/client";
import { sessions } from "../db/schema";
import type { Executor } from "../repos/executor";
import * as sessionsRepo from "../repos/sessions";
import * as usersRepo from "../repos/users";
import { hashToken, newToken } from "../security/tokens";
import { createSession, resolveSession } from "./sessions";

// Os números do plano (R26-4) escritos por extenso: mudar a constante do código tem de quebrar o teste.
const IDLE_DAYS = 30;
const MAX_DAYS = 365;

const DAY = 86_400_000;
const T0 = new Date("2026-12-01T12:00:00Z");
const after = (days: number, from: Date = T0) => new Date(from.getTime() + days * DAY);

async function newUser(email = "ana@exemplo.com") {
  return usersRepo.insert(db, { email, displayName: "Ana" });
}

const rowOf = async (token: string) =>
  (
    await db
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)))
  )[0];

describe("createSession", () => {
  it("devolve o token, e o banco guarda só o hash", async () => {
    const user = await newUser();
    const token = await createSession(db, user.id, T0);
    expect(token).toMatch(/^[0-9a-zA-Z]{24}$/);
    const all = await db.select().from(sessions);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ userId: user.id, tokenHash: hashToken(token) });
    expect(JSON.stringify(all)).not.toContain(token);
  });

  it("cada login é um token novo (sem fixação de sessão)", async () => {
    const user = await newUser();
    const a = await createSession(db, user.id, T0);
    const b = await createSession(db, user.id, T0);
    expect(a).not.toBe(b);
    expect(await db.select().from(sessions)).toHaveLength(2);
  });

  it("vence em 30 dias sem uso", async () => {
    const user = await newUser();
    const token = await createSession(db, user.id, T0);
    expect((await rowOf(token))!.expiresAt).toEqual(after(IDLE_DAYS));
  });
});

describe("resolveSession", () => {
  it("devolve a sessão e a conta", async () => {
    const user = await newUser();
    const token = await createSession(db, user.id, T0);
    const found = await resolveSession(db, token, after(0.1));
    expect(found?.user).toMatchObject({ id: user.id, email: "ana@exemplo.com" });
    expect(found?.session.userId).toBe(user.id);
  });

  it("token ausente, desconhecido ou de outra conta: null", async () => {
    await newUser();
    expect(await resolveSession(db, undefined, T0)).toBeNull();
    expect(await resolveSession(db, "", T0)).toBeNull();
    expect(await resolveSession(db, newToken(), T0)).toBeNull();
  });

  it("token com a forma errada nem vai ao banco", async () => {
    const boom = new Proxy(
      {},
      {
        get() {
          throw new Error("foi ao banco");
        },
      },
    ) as unknown as Executor;
    for (const token of [
      "curto",
      "x".repeat(25),
      "' or 1=1 --",
      "a".repeat(23) + "-",
      "ç".repeat(24),
    ]) {
      expect(await resolveSession(boom, token, T0)).toBeNull();
    }
  });

  it("vence com 30 dias parada, e a linha vencida é apagada", async () => {
    const user = await newUser();
    const almost = await createSession(db, user.id, T0);
    const exact = await createSession(db, user.id, T0);
    expect(await resolveSession(db, almost, after(IDLE_DAYS - 0.01))).not.toBeNull();
    expect(await resolveSession(db, exact, after(IDLE_DAYS))).toBeNull();
    expect(await rowOf(exact)).toBeUndefined();
    expect(await resolveSession(db, exact, after(1))).toBeNull(); // continua apagada
  });

  it("renova com o uso, mas no máximo uma vez por dia (pouca escrita)", async () => {
    const user = await newUser();
    const token = await createSession(db, user.id, T0);

    // Dentro do primeiro dia: nada é escrito.
    await resolveSession(db, token, after(0.5));
    expect((await rowOf(token))!.lastSeenAt).toEqual(T0);

    // Passado um dia: renova para 30 dias a partir de agora.
    const day2 = after(2);
    const found = await resolveSession(db, token, day2);
    const row = (await rowOf(token))!;
    expect(row.lastSeenAt).toEqual(day2);
    expect(row.expiresAt).toEqual(after(IDLE_DAYS, day2));
    expect(found?.session.expiresAt).toEqual(row.expiresAt);

    // Meio dia depois: de novo nada é escrito.
    await resolveSession(db, token, after(0.5, day2));
    expect((await rowOf(token))!.lastSeenAt).toEqual(day2);
  });

  it("nunca passa de 365 dias, nem em uso diário", async () => {
    const user = await newUser();
    const token = await createSession(db, user.id, T0);
    const hardLimit = after(MAX_DAYS);
    for (let day = 20; day <= 360; day += 20) {
      expect(await resolveSession(db, token, after(day))).not.toBeNull();
      expect((await rowOf(token))!.expiresAt.getTime()).toBeLessThanOrEqual(hardLimit.getTime());
    }
    // No dia 360 o vencimento foi cortado em 365.
    expect((await rowOf(token))!.expiresAt).toEqual(hardLimit);
    expect(await resolveSession(db, token, after(MAX_DAYS - 0.01))).not.toBeNull();
    expect(await resolveSession(db, token, after(MAX_DAYS))).toBeNull();
    expect(await rowOf(token)).toBeUndefined();
  });

  it("um vencimento gravado além dos 365 dias não vale: o limite duro é conferido à parte", async () => {
    const user = await newUser();
    const token = newToken();
    await sessionsRepo.insert(db, {
      userId: user.id,
      tokenHash: hashToken(token),
      createdAt: T0,
      lastSeenAt: after(300),
      expiresAt: after(MAX_DAYS + 35),
    });
    // Sem nenhum acesso antes (um acesso renovaria e cortaria o vencimento em 365): só o limite duro vale.
    expect(await resolveSession(db, token, after(MAX_DAYS + 1))).toBeNull();
  });

  it("apagar a conta derruba as sessões dela, e só as dela", async () => {
    const ana = await newUser("ana@exemplo.com");
    const bia = await newUser("bia@exemplo.com");
    const anaToken = await createSession(db, ana.id, T0);
    const biaToken = await createSession(db, bia.id, T0);
    await usersRepo.remove(db, ana.id);
    expect(await resolveSession(db, anaToken, after(1))).toBeNull();
    expect(await resolveSession(db, biaToken, after(1))).not.toBeNull();
  });
});

describe("sessionsRepo.removeAllForUser", () => {
  it("apaga todas as sessões da conta e conta quantas", async () => {
    const ana = await newUser("ana@exemplo.com");
    const bia = await newUser("bia@exemplo.com");
    await createSession(db, ana.id, T0);
    await createSession(db, ana.id, T0);
    const biaToken = await createSession(db, bia.id, T0);
    expect(await sessionsRepo.removeAllForUser(db, ana.id)).toBe(2);
    expect(await sessionsRepo.removeAllForUser(db, ana.id)).toBe(0);
    expect(await resolveSession(db, biaToken, after(0.1))).not.toBeNull();
  });
});
