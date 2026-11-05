import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { invites } from "../db/schema";
import { resetEnvForTests } from "../env";
import * as invitesRepo from "../repos/invites";
import * as listenersRepo from "../repos/listeners";
import * as usersRepo from "../repos/users";
import { hashToken, newToken } from "../security/tokens";
import { DAY, T0, at, seedPlaylist } from "../test/fixtures";
import { startListener } from "./listener";

// As duas janelas de `startListener` com convite (T131), feitas à mão: o convite revogado entre o portão e a trava, e dois
// aparelhos começando ao mesmo tempo. Sem o gancho, as duas passam rápido demais para um teste pegá-las.

const hooks = vi.hoisted(() => ({
  beforeLock: null as null | (() => Promise<void>),
  afterLock: null as null | (() => Promise<void>),
}));

vi.mock("../repos/invites", async (importOriginal) => {
  const real = await importOriginal<typeof import("../repos/invites")>();
  return {
    ...real,
    lockInPlaylist: async (...args: Parameters<typeof real.lockInPlaylist>) => {
      await hooks.beforeLock?.();
      const row = await real.lockInPlaylist(...args);
      await hooks.afterLock?.();
      return row;
    },
  };
});

const START = at(T0 + DAY / 2);

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  hooks.beforeLock = null;
  hooks.afterLock = null;
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function setup() {
  const playlist = await seedPlaylist({ calendarMode: "per_listener", audience: "invite" });
  const user = await usersRepo.insert(db, { email: "corrida@exemplo.com", displayName: "C" });
  const invite = await invitesRepo.insert(db, {
    playlistId: playlist.id,
    code: newToken(),
    status: "claimed",
    claimedAt: START,
    claimedUserId: user.id,
    claimTokenHash: hashToken(newToken()),
  });
  return { playlist, who: { userId: user.id, claimToken: null }, invite };
}

const row = async (id: string) => (await db.select().from(invites).where(eq(invites.id, id)))[0]!;

describe("startListener com convite: as janelas de corrida", () => {
  it("revogado depois do portão e antes da trava: não começa, não cria ouvinte e não grava nada", async () => {
    const { playlist, who, invite } = await setup();
    hooks.beforeLock = async () => {
      await db.update(invites).set({ status: "revoked" }).where(eq(invites.id, invite.id));
    };
    expect(await startListener(playlist.slug, START, null, who)).toEqual({ kind: "forbidden" });
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(0);
    expect((await row(invite.id)).listenerId).toBeNull();
  });

  it("a trava segura o segundo aparelho até o primeiro gravar: um ouvinte só, mesmo com a gravação demorando", async () => {
    const { playlist, who, invite } = await setup();
    // Quem pega a trava a segura por um tempo: os outros precisam esperar por ela, e não ler o convite ainda sem ouvinte.
    hooks.afterLock = () => new Promise((resolve) => setTimeout(resolve, 120));
    const results = await Promise.all([
      startListener(playlist.slug, START, null, who),
      startListener(playlist.slug, START, null, who),
      startListener(playlist.slug, START, null, who),
    ]);
    expect(results.map((result) => result.kind).sort()).toEqual([
      "already-started",
      "already-started",
      "started",
    ]);
    expect(await listenersRepo.countByPlaylist(db, playlist.id)).toBe(1);
    expect((await row(invite.id)).listenerId).not.toBeNull();
  });
});
