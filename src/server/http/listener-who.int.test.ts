import { describe, expect, it } from "vitest";
import { createSession } from "../auth/sessions";
import { db } from "../db/client";
import * as usersRepo from "../repos/users";
import { newToken } from "../security/tokens";
import { listenerWhoFrom } from "./listener-who";

// Quem pede, lido dos cookies do pedido (T127): a conta da sessão e o token do aparelho **desta** playlist.

const NOW = new Date("2026-12-01T12:00:00Z");
const headers = (cookie?: string) => new Headers(cookie ? { cookie } : {});

async function account() {
  const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
  return { user, session: await createSession(db, user.id, NOW) };
}

describe("listenerWhoFrom", () => {
  it("sem cookies: ninguém", async () => {
    expect(await listenerWhoFrom(headers(), "lista-aaaa1111", NOW)).toEqual({
      userId: null,
      claimToken: null,
    });
  });

  it("a sessão dá a conta", async () => {
    const { user, session } = await account();
    expect(
      await listenerWhoFrom(headers(`sereno_session=${session}`), "lista-aaaa1111", NOW),
    ).toEqual({ userId: user.id, claimToken: null });
  });

  it("o cookie do aparelho desta playlist dá o token; o de outra playlist não", async () => {
    const token = newToken();
    expect(
      await listenerWhoFrom(headers(`sereno_i_lista-aaaa1111=${token}`), "lista-aaaa1111", NOW),
    ).toEqual({ userId: null, claimToken: token });
    expect(
      await listenerWhoFrom(headers(`sereno_i_outra-bbbb2222=${token}`), "lista-aaaa1111", NOW),
    ).toEqual({ userId: null, claimToken: null });
  });

  it("os dois juntos", async () => {
    const { user, session } = await account();
    const token = newToken();
    expect(
      await listenerWhoFrom(
        headers(`sereno_session=${session}; sereno_i_lista-aaaa1111=${token}`),
        "lista-aaaa1111",
        NOW,
      ),
    ).toEqual({ userId: user.id, claimToken: token });
  });

  it("sessão que não existe, vencida ou com a forma errada: sem conta, sem erro", async () => {
    const { session } = await account();
    const later = new Date(NOW.getTime() + 40 * 86_400_000);
    expect(
      (await listenerWhoFrom(headers(`sereno_session=${newToken()}`), "x-aaaa1111", NOW)).userId,
    ).toBeNull();
    expect(
      (await listenerWhoFrom(headers(`sereno_session=${session}`), "x-aaaa1111", later)).userId,
    ).toBeNull();
    expect(
      (await listenerWhoFrom(headers("sereno_session=curto"), "x-aaaa1111", NOW)).userId,
    ).toBeNull();
  });

  it("um token do aparelho com a forma errada, ou um slug inválido, não vira nada", async () => {
    expect(
      await listenerWhoFrom(headers("sereno_i_lista-aaaa1111=curto"), "lista-aaaa1111", NOW),
    ).toEqual({ userId: null, claimToken: null });
    expect(await listenerWhoFrom(headers(`sereno_i_../x=${newToken()}`), "../x", NOW)).toEqual({
      userId: null,
      claimToken: null,
    });
  });
});
