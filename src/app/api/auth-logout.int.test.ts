import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, resolveSession } from "@/server/auth/sessions";
import { db } from "@/server/db/client";
import { resetEnvForTests } from "@/server/env";
import * as sessionsRepo from "@/server/repos/sessions";
import * as usersRepo from "@/server/repos/users";
import { hashToken, newToken } from "@/server/security/tokens";
import { POST } from "./auth/logout/route";

const BASE = "http://127.0.0.1:3000";
const NOW = new Date("2026-12-01T12:00:00Z");

const post = (cookie?: string, extra: Record<string, string> = {}) =>
  POST(
    new Request(`${BASE}/api/auth/logout`, {
      method: "POST",
      headers: { ...(cookie ? { cookie } : {}), ...extra },
    }),
  );

beforeEach(() => {
  vi.stubEnv("PUBLIC_URL", undefined);
  vi.stubEnv("NODE_ENV", "test");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

async function account() {
  const user = await usersRepo.insert(db, { email: "ana@exemplo.com", displayName: "Ana" });
  const here = await createSession(db, user.id, NOW);
  const elsewhere = await createSession(db, user.id, NOW);
  return { user, here, elsewhere };
}

describe("POST /api/auth/logout", () => {
  it("apaga a sessão deste aparelho e o cookie, e só essa sessão", async () => {
    const { here, elsewhere } = await account();
    const response = await post(`sereno_session=${here}`);
    expect(response.status).toBe(204);
    expect(response.headers.get("set-cookie")).toBe(
      "sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await resolveSession(db, here, NOW)).toBeNull();
    expect(await resolveSession(db, elsewhere, NOW)).not.toBeNull(); // o outro aparelho segue logado
  });

  it("sem cookie, com cookie desconhecido ou fora da forma: 204 do mesmo jeito, sem apagar nada", async () => {
    const { here } = await account();
    for (const cookie of [
      undefined,
      `sereno_session=${newToken()}`,
      "sereno_session=curto",
      "sereno_session=",
    ]) {
      const response = await post(cookie);
      expect(response.status, String(cookie)).toBe(204);
      expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    }
    expect(await resolveSession(db, here, NOW)).not.toBeNull();
  });

  it("sair duas vezes não é erro", async () => {
    const { here } = await account();
    expect((await post(`sereno_session=${here}`)).status).toBe(204);
    expect((await post(`sereno_session=${here}`)).status).toBe(204);
  });

  it("com PUBLIC_URL em https, o cookie que apaga leva Secure (o navegador só troca um cookie igual)", async () => {
    vi.stubEnv("PUBLIC_URL", "https://sereno.exemplo.com");
    resetEnvForTests();
    const response = await post();
    expect(response.headers.get("set-cookie")).toBe(
      "sereno_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure",
    );
  });

  it("pedido de outro site é recusado (403) e a sessão continua", async () => {
    const { here } = await account();
    const response = await post(`sereno_session=${here}`, { "sec-fetch-site": "cross-site" });
    expect(response.status).toBe(403);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await resolveSession(db, here, NOW)).not.toBeNull();
  });

  it("funciona sem nenhuma forma de entrar configurada (limpar o próprio cookie nunca falha)", async () => {
    const { here } = await account();
    expect((await post(`sereno_session=${here}`)).status).toBe(204);
  });
});

describe("sessionsRepo.removeByTokenHash", () => {
  it("apaga pelo hash e diz se havia", async () => {
    const { here } = await account();
    expect(await sessionsRepo.removeByTokenHash(db, hashToken(here))).toBe(true);
    expect(await sessionsRepo.removeByTokenHash(db, hashToken(here))).toBe(false);
  });
});
