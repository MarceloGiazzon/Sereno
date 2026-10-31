import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/server/db/client";
import { tracks } from "@/server/db/schema";
import { resetEnvForTests } from "@/server/env";
import { DAY, T0, at, seedPlaylist } from "@/server/test/fixtures";
import { GET } from "./cron/revalidate-links/route";

const SECRET = "segredo-do-agendador-0123456789";
const call = (headers: Record<string, string | undefined> = {}) =>
  GET(
    new Request("http://127.0.0.1:3000/api/cron/revalidate-links", {
      headers: Object.fromEntries(
        Object.entries(headers).filter(([, v]) => v !== undefined),
      ) as Record<string, string>,
    }),
  );

beforeEach(() => {
  vi.stubEnv("SERENO_TEST_CLOCK", "1");
  vi.stubEnv("SERENO_FAKE_OEMBED", "1"); // nenhuma rede: o verificador responde ok
  vi.stubEnv("CRON_SECRET", SECRET);
  resetEnvForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("GET /api/cron/revalidate-links", () => {
  it("sem CRON_SECRET na instância a rota não existe (404), com ou sem Bearer", async () => {
    vi.stubEnv("CRON_SECRET", "");
    resetEnvForTests();
    await seedPlaylist();
    for (const headers of [{}, { authorization: `Bearer ${SECRET}` }]) {
      expect((await call(headers)).status).toBe(404);
    }
    expect(await db.select().from(tracks).where(eq(tracks.linkStatus, "ok"))).toEqual([]);
  });

  it("sem o Bearer certo: 401, e nada é checado", async () => {
    await seedPlaylist();
    for (const authorization of [
      undefined,
      "",
      "Bearer",
      `Bearer ${SECRET}x`,
      `Basic ${SECRET}`,
      SECRET,
    ]) {
      const response = await call(authorization === undefined ? {} : { authorization });
      expect(response.status, String(authorization)).toBe(401);
    }
    expect(await db.select().from(tracks).where(eq(tracks.linkStatus, "ok"))).toEqual([]);
  });

  it("com o Bearer certo: checa as faixas ainda não liberadas (no relógio do pedido) e diz quantas", async () => {
    const p = await seedPlaylist();
    const response = await call({
      authorization: `Bearer ${SECRET}`,
      "x-sereno-now": at(T0 + 2 * DAY + 3_600_000).toISOString(),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ checked: 2 });
    const rows = await db.select().from(tracks).where(eq(tracks.playlistId, p.id));
    expect(
      rows
        .filter((row) => row.linkStatus === "ok")
        .map((row) => row.position)
        .sort(),
    ).toEqual([4, 5]);
  });
});
