import { describe, expect, it, vi } from "vitest";
import type { OAuthProfile } from "../auth/oauth";
import { db } from "../db/client";
import * as usersRepo from "../repos/users";

// A corrida de `linkIdentity` sem depender da sorte: a leitura `findByProvider` "não vê" a identidade que outra ligação
// igual acabou de confirmar (devolve `undefined` uma vez), e só a leitura seguinte, `listByUser`, a vê.
const stale = vi.hoisted(() => ({ misses: 0 }));
vi.mock("../repos/identities", async (importOriginal) => {
  const original = await importOriginal<typeof import("../repos/identities")>();
  return {
    ...original,
    findByProvider: async (...args: Parameters<typeof original.findByProvider>) => {
      if (stale.misses > 0) {
        stale.misses -= 1;
        return undefined;
      }
      return original.findByProvider(...args);
    },
  };
});

import * as identitiesRepo from "../repos/identities";
import { linkIdentity } from "./accounts";

const NOW = new Date("2026-12-01T12:00:00Z");
const profile = (providerUserId: string): OAuthProfile => ({
  providerUserId,
  email: "ana@exemplo.com",
  emailVerified: true,
  name: "Ana",
});

async function userWith(providerUserId: string) {
  const user = await usersRepo.insert(db, {
    email: "ana@exemplo.com",
    displayName: "Ana",
    emailVerifiedAt: NOW,
  });
  await identitiesRepo.insert(db, {
    userId: user.id,
    provider: "google",
    providerUserId,
    email: "ana@exemplo.com",
    createdAt: NOW,
  });
  return user;
}

describe("linkIdentity: a leitura que perdeu a corrida", () => {
  it("a identidade que acabou de ser confirmada é a mesma: already-linked, não provider-taken", async () => {
    const user = await userWith("g-1");
    stale.misses = 1;
    expect(await linkIdentity(user.id, "google", profile("g-1"), NOW)).toBe("already-linked");
    expect(stale.misses).toBe(0);
  });

  it("se a que apareceu é outra do mesmo provedor, continua provider-taken", async () => {
    const user = await userWith("g-1");
    stale.misses = 1;
    expect(await linkIdentity(user.id, "google", profile("g-2"), NOW)).toBe("provider-taken");
  });
});
