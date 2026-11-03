import { describe, expect, it, vi } from "vitest";
import { releaseAt } from "../../core/calendar";
import { DAY, T0, at, seedPlaylist as seed } from "../test/fixtures";
import { startListener } from "../services/listener";
import { subscribe, type PushSender } from "../services/push";
import { pushSubscriptions } from "../db/schema";
import { calendarConfigOf } from "../views/listener";
import { notifyReleases } from "./notify-releases";
import { db } from "../db/client";
import { listeners } from "../db/schema";
import { PATCH as patchEdit } from "../../app/api/edit/[token]/route";
import { hashToken, newToken } from "../security/tokens";
import { readNoticeHealth } from "./health";
import { enableTimerWake, ensureWake, runWake, timerBackend, type WakeBackend } from "./wake";

// O planejamento a partir de linhas de verdade (a playlist, as assinaturas, os ouvintes), com um
// despertador de mentira que só anota o instante pedido.

const sender: PushSender = async () => "sent";
let n = 0;
const target = () => {
  n += 1;
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/wake-${n}`,
    keys: { p256dh: "p", auth: "a" },
  };
};
const fake = () => {
  const schedule = vi.fn<WakeBackend["schedule"]>().mockResolvedValue(undefined);
  return { backend: { name: "fake", schedule } satisfies WakeBackend, schedule };
};

describe("ensureWake com o banco", () => {
  it("sem assinaturas não agenda nada", async () => {
    await seed();
    const { backend, schedule } = fake();
    expect(await ensureWake(at(T0 - DAY), backend)).toBeNull();
    expect(schedule).not.toHaveBeenCalled();
  });

  it("agenda o instante exato da primeira faixa e, depois de avisar, o da segunda", async () => {
    const playlist = await seed();
    const cfg = calendarConfigOf(playlist);
    const first = releaseAt(cfg, 1);
    const second = releaseAt(cfg, 2);
    const before = at(first.getTime() - 5 * DAY);
    await subscribe(playlist.slug, { ...target() }, before);

    const { backend, schedule } = fake();
    expect((await ensureWake(before, backend))?.at).toEqual(first);
    expect(schedule).toHaveBeenLastCalledWith(first, before);

    // No instante: a faixa 1 chegou, o aviso sai e o próximo despertar é o da faixa 2.
    expect((await notifyReleases(first, sender)).sent).toBe(1);
    expect((await ensureWake(first, backend))?.at).toEqual(second);
    expect(schedule).toHaveBeenLastCalledWith(second, first);
  });

  it("aviso devido que falhou volta a ser tentado logo, sem esperar a faixa seguinte", async () => {
    const playlist = await seed();
    const first = releaseAt(calendarConfigOf(playlist), 1);
    await subscribe(playlist.slug, { ...target() }, at(first.getTime() - DAY));
    const failing: PushSender = async () => "failed";
    await notifyReleases(first, failing);

    const { backend } = fake();
    const plan = await ensureWake(first, backend);
    expect(plan?.kind).toBe("retry");
    expect(plan!.at.getTime() - first.getTime()).toBeLessThan(5 * 60_000);
  });

  it("uma queda de 6 min não apaga ninguém: as tentativas se espaçam e o aviso sai quando o serviço volta (T96)", async () => {
    const playlist = await seed();
    const first = releaseAt(calendarConfigOf(playlist), 1);
    const a = target();
    const b = target();
    await subscribe(playlist.slug, a, at(first.getTime() - DAY));
    await subscribe(playlist.slug, b, at(first.getTime() - DAY));
    const outageMs = 6 * 60_000;
    const { backend } = fake();
    let back = false;
    const flaky: PushSender = async () => (back ? "sent" : "failed");

    let now = first;
    const attempts: number[] = [];
    for (;;) {
      back = now.getTime() - first.getTime() >= outageMs;
      const result = await notifyReleases(now, flaky);
      attempts.push((now.getTime() - first.getTime()) / 60_000);
      if (back) {
        expect(result).toMatchObject({ due: 2, sent: 2 });
        break;
      }
      expect(result).toMatchObject({ failed: 2 });
      // as duas continuam no banco, com o aviso ainda devido
      const rows = await db.select().from(pushSubscriptions);
      expect(rows).toHaveLength(2);
      const plan = await ensureWake(now, backend);
      expect(plan?.kind).toBe("retry");
      now = plan!.at;
    }
    // 1, 2 e 4 min entre as tentativas: 0, 1, 3 e, passada a queda, 7
    expect(attempts).toEqual([0, 1, 3, 7]);
    const rows = await db.select().from(pushSubscriptions);
    expect(rows.map((r) => [r.lastNotifiedPosition, r.failedCount, r.failingSince])).toEqual([
      [1, 0, null],
      [1, 0, null],
    ]);
  });

  it("um despertar e o intervalo no mesmo instante de liberação mandam um aviso só (T97)", async () => {
    const playlist = await seed();
    const first = releaseAt(calendarConfigOf(playlist), 1);
    await subscribe(playlist.slug, target(), at(first.getTime() - DAY));
    let calls = 0;
    const slow: PushSender = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 200));
      return "sent";
    };
    const { backend } = fake();

    const [woke, interval] = await Promise.all([
      runWake(
        () => first,
        backend,
        async () => {},
        slow,
      ),
      notifyReleases(first, slow),
    ]);

    expect(calls).toBe(1);
    expect(woke.sent + interval.sent).toBe(1);
    expect(woke.skipped + interval.skipped).toBe(1);
    expect((await db.select().from(pushSubscriptions))[0]).toMatchObject({
      lastNotifiedPosition: 1,
      claimedUntil: null,
    });
  });

  it("pôr o epílogo pelo PATCH agenda o instante N+1, quando todos já foram avisados da última faixa (T99)", async () => {
    // Faixas 1 a 3 já chegaram (UTC 00:00); o epílogo chegaria amanhã.
    const startDate = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10);
    const editToken = newToken();
    const playlist = await seed({ startDate, editTokenHash: hashToken(editToken) }, 3);
    await subscribe(playlist.slug, target(), new Date());
    const cfg = calendarConfigOf(playlist);
    const off = enableTimerWake(sender);
    try {
      const patch = (body: unknown) =>
        patchEdit(
          new Request(`http://127.0.0.1:3000/api/edit/${editToken}`, {
            method: "PATCH",
            headers: { "content-type": "application/json", "x-forwarded-for": "10.9.0.1" },
            body: JSON.stringify(body),
          }),
          { params: Promise.resolve({ token: editToken }) },
        );

      // Só o título: nada é replanejado.
      expect((await patch({ title: "Outro título" })).status).toBe(200);
      expect((await readNoticeHealth()).nextWake).toBeNull();

      expect((await patch({ epilogue: "Até a próxima" })).status).toBe(200);
      expect((await readNoticeHealth()).nextWake).toMatchObject({
        backend: "timer",
        at: releaseAt(cfg, 4).toISOString(),
      });

      // Apagar o epílogo tira o instante.
      expect((await patch({ epilogue: null })).status).toBe(200);
      expect((await readNoticeHealth()).nextWake).toMatchObject({ at: null });
    } finally {
      off();
    }
  });

  it("modo presente: usa o início do ouvinte que assinou, não o da playlist", async () => {
    const playlist = await seed({ calendarMode: "per_listener" });
    const startedAt = at(T0 + 3 * DAY + 7 * 60_000);
    const started = await startListener(playlist.slug, startedAt);
    if (started.kind !== "started") throw new Error("deveria ter começado");
    await subscribe(playlist.slug, target(), startedAt, started.token);

    const { backend } = fake();
    const plan = await ensureWake(startedAt, backend);
    expect(plan?.kind).toBe("release");
    expect(plan!.at).toEqual(releaseAt(calendarConfigOf(playlist), 2, startedAt));
  });
});

describe("o aviso sai no instante exato, com temporizador real e o banco", () => {
  it("modo presente: a faixa 2 chega 3 s depois e o aviso sai ali, nunca antes", async () => {
    // Dia de 300 s e um ouvinte que começou há 300 s - 3 s: a faixa 2 chega daqui a 3 s.
    const playlist = await seed({ calendarMode: "per_listener", dayLengthSeconds: 300 });
    const now = Date.now();
    const startedAt = new Date(now - 300_000 + 3_000);
    const started = await startListener(playlist.slug, startedAt);
    if (started.kind !== "started") throw new Error("deveria ter começado");
    await subscribe(playlist.slug, target(), startedAt, started.token);
    expect(await db.select().from(listeners)).toHaveLength(1);
    const release = releaseAt(calendarConfigOf(playlist), 2, startedAt).getTime();
    expect(release - Date.now()).toBeGreaterThan(1_500);

    const sentAt: number[] = [];
    const off = enableTimerWake(async () => {
      sentAt.push(Date.now());
      return "sent";
    });
    try {
      await ensureWake(new Date(), timerBackend);
      await new Promise((resolve) => setTimeout(resolve, release - Date.now() + 1_500));
    } finally {
      off();
    }

    expect(sentAt).toHaveLength(1);
    expect(sentAt[0]! - release).toBeGreaterThanOrEqual(0); // nunca antes da faixa
    expect(sentAt[0]! - release).toBeLessThan(250); // e no máximo uma fração de segundo depois
  }, 15_000);
});
