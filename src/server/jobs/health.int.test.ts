import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import { instanceSettings, pushSubscriptions } from "../db/schema";
import * as settingsRepo from "../repos/settings";
import { subscribe } from "../services/push";
import { T0, at, seedPlaylist } from "../test/fixtures";
import { readNoticeHealth, recordNextWake, recordRun } from "./health";

const HOUR = 3_600_000;

// O registro dos avisos para o `/admin` (T65), com o banco de verdade.

const result = { due: 3, sent: 2, failed: 1, gone: 0, skipped: 0 };
/** O que fica gravado: `skipped` não entra no registro do /admin. */
const stored = { due: 3, sent: 2, failed: 1, gone: 0 };
let n = 0;
const subscription = () => {
  n += 1;
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/health-${n}`,
    keys: { p256dh: "p", auth: "a" },
  };
};

describe("saúde dos avisos", () => {
  it("sem nada gravado: nenhuma execução, nenhum despertar, nenhuma assinatura", async () => {
    expect(await readNoticeHealth()).toEqual({
      runs: {},
      nextWake: null,
      subscriptions: { total: 0, failing: 0 },
    });
  });

  it("cada origem guarda só a sua última execução, e o despertar guarda o último plano", async () => {
    await recordRun("cron", at(T0), result);
    await recordRun("cron", at(T0 + HOUR), { ...result, sent: 3 });
    await recordRun("wake", at(T0 + 2 * HOUR), result);
    await recordNextWake(at(T0 + 2 * HOUR), "queue", at(T0 + 5 * HOUR));
    await recordNextWake(at(T0 + 3 * HOUR), "queue", null);

    expect(await readNoticeHealth()).toMatchObject({
      runs: {
        cron: { at: at(T0 + HOUR).toISOString(), ...stored, sent: 3 },
        wake: { at: at(T0 + 2 * HOUR).toISOString(), ...stored },
      },
      nextWake: { plannedAt: at(T0 + 3 * HOUR).toISOString(), at: null, backend: "queue" },
    });
    // Uma linha por chave, nunca um histórico que cresce.
    const keys = (await db.select().from(instanceSettings)).map((row) => row.key).sort();
    expect(keys).toEqual(["notices.cron", "notices.next-wake", "notices.wake"]);
  });

  it("um valor gravado com outro formato conta como ausente, sem derrubar a página", async () => {
    await settingsRepo.put(db, "notices.cron", { at: "ontem", sent: "muitos" });
    await settingsRepo.put(db, "notices.next-wake", 42);
    await recordRun("interval", at(T0), result);
    const health = await readNoticeHealth();
    expect(health.runs).toEqual({ interval: { at: at(T0).toISOString(), ...stored } });
    expect(health.nextWake).toBeNull();
  });

  it("conta as assinaturas e as que têm falha pendente", async () => {
    const playlist = await seedPlaylist();
    for (let i = 0; i < 3; i++) {
      await subscribe(playlist.slug, subscription(), at(T0 + HOUR));
    }
    const [first] = await db.select().from(pushSubscriptions).limit(1);
    await db
      .update(pushSubscriptions)
      .set({ failedCount: 2 })
      .where(eq(pushSubscriptions.id, first!.id));
    expect((await readNoticeHealth()).subscriptions).toEqual({ total: 3, failing: 1 });
  });

  it("uma falha ao gravar não escapa: o aviso já saiu e importa mais que o registro", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const put = vi.spyOn(settingsRepo, "put").mockRejectedValueOnce(new Error("banco fora"));
    await expect(recordRun("wake", at(T0), result)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledOnce();
    put.mockRestore();
    error.mockRestore();
  });
});
