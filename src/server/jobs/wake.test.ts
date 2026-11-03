import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Playlist } from "../db/schema";
import type { PendingSubscription } from "../repos/push";

const send = vi.fn();
vi.mock("@vercel/queue", () => ({ send: (...args: unknown[]) => send(...args) }));
// O planejamento é puro: o que ele lê do banco e o aviso em si são testados à parte.
vi.mock("../db/client", () => ({ db: {} }));
const listPending = vi.fn();
vi.mock("../repos/push", () => ({ listPending: (...args: unknown[]) => listPending(...args) }));
const notifyReleases = vi.fn();
vi.mock("./notify-releases", () => ({
  notifyReleases: (...args: unknown[]) => notifyReleases(...args),
}));
// O registro para o `/admin` (T65) é testado com o banco; aqui só se confere o que lhe é passado.
const recordRun = vi.fn();
const recordNextWake = vi.fn();
vi.mock("./health", () => ({
  recordRun: (...args: unknown[]) => recordRun(...args),
  recordNextWake: (...args: unknown[]) => recordNextWake(...args),
}));
const vercel = { value: undefined as string | undefined };
vi.mock("../env", () => ({ env: () => ({ VERCEL: vercel.value }) }));

import {
  WAKE_HORIZON_MS,
  WAKE_LEAD_MS,
  WAKE_MAX_WAIT_MS,
  WAKE_RETRY_MAX_MS,
  WAKE_RETRY_MS,
  WAKE_TOPIC,
  defaultBackend,
  enableTimerWake,
  ensureWake,
  planWake,
  queueBackend,
  retryDelayMs,
  runWake,
  sleepUntil,
  timerBackend,
  wakeAfterChange,
} from "./wake";

const at = (iso: string) => new Date(iso);

function sub(overrides: Partial<PendingSubscription> = {}, playlist: Partial<Playlist> = {}) {
  return {
    id: "s1",
    endpoint: "https://push.example/1",
    p256dh: "k",
    auth: "a",
    locale: "pt-BR",
    lastNotifiedPosition: 0,
    failedCount: 0,
    listenerStartedAt: null,
    trackCount: 3,
    playlist: {
      startDate: "2026-12-01",
      releaseTime: "08:00",
      timezone: "UTC",
      calendarMode: "fixed",
      dayLengthSeconds: 86_400,
      ...playlist,
    } as Playlist,
    ...overrides,
  } satisfies PendingSubscription;
}

describe("planWake: epílogo (T77)", () => {
  it("o despertar seguinte ao da última faixa é o do epílogo, no instante N+1", () => {
    const last = sub({ lastNotifiedPosition: 3 }, { epilogue: "Fim" });
    // A faixa 3 chegou em 3/12 às 8h; o epílogo chega em 4/12 às 8h.
    expect(planWake([last], at("2026-12-03T09:00:00Z"))).toEqual({
      at: at("2026-12-04T08:00:00Z"),
      kind: "release",
    });
  });

  it("sem epílogo nada muda: depois da última faixa não há o que esperar", () => {
    expect(planWake([sub({ lastNotifiedPosition: 3 })], at("2026-12-03T09:00:00Z"))).toBeNull();
  });

  it("antes do instante do epílogo não há aviso devido; depois, há", () => {
    const last = sub({ lastNotifiedPosition: 3 }, { epilogue: "Fim" });
    expect(planWake([last], at("2026-12-04T07:59:59.999Z"))?.kind).toBe("release");
    expect(planWake([last], at("2026-12-04T08:00:00Z"))?.kind).toBe("retry");
  });

  it("modo presente: o epílogo conta do início do ouvinte", () => {
    const mine = sub(
      { lastNotifiedPosition: 3, listenerStartedAt: at("2026-12-10T15:00:00Z") },
      { calendarMode: "per_listener", epilogue: "Fim" },
    );
    expect(planWake([mine], at("2026-12-12T16:00:00Z"))?.at).toEqual(at("2026-12-13T15:00:00Z"));
  });
});

describe("planWake", () => {
  it("é o instante exato da próxima faixa a chegar", () => {
    const plan = planWake([sub()], at("2026-11-30T12:00:00Z"));
    expect(plan).toEqual({ at: at("2026-12-01T08:00:00Z"), kind: "release" });
  });

  it("entre duas playlists, vale a que chega primeiro", () => {
    const early = sub({ id: "a" }, { releaseTime: "06:30" });
    const late = sub({ id: "b" }, { releaseTime: "20:00" });
    const plan = planWake([late, early], at("2026-12-01T00:00:00Z"));
    expect(plan?.at).toEqual(at("2026-12-01T06:30:00Z"));
  });

  it("no modo presente cada assinatura tem o calendário do seu ouvinte", () => {
    const mine = sub(
      { listenerStartedAt: at("2026-12-01T10:00:00Z"), lastNotifiedPosition: 1 }, // a 1ª chegou com o início
      { calendarMode: "per_listener", dayLengthSeconds: 300 },
    );
    const plan = planWake([mine], at("2026-12-01T10:01:00Z"));
    expect(plan?.kind).toBe("release");
    expect(plan!.at.getTime()).toBeGreaterThan(at("2026-12-01T10:01:00Z").getTime());
  });

  it("modo presente sem ouvinte não tem calendário: nada a esperar", () => {
    const orphan = sub({ listenerStartedAt: null }, { calendarMode: "per_listener" });
    expect(planWake([orphan], at("2026-12-01T10:00:00Z"))).toBeNull();
  });

  it("aviso devido que não saiu (envio falhou) pede nova tentativa em pouco tempo", () => {
    const now = at("2026-12-02T09:00:00Z"); // 2 faixas liberadas, 0 avisadas
    const plan = planWake([sub({ lastNotifiedPosition: 0 })], now);
    expect(plan).toEqual({ at: new Date(now.getTime() + WAKE_RETRY_MS), kind: "retry" });
  });

  it("a espera da nova tentativa dobra a cada falha seguida, até 60 min (T96)", () => {
    const now = at("2026-12-02T09:00:00Z"); // 2 faixas liberadas, 0 avisadas
    const wait = (failedCount: number) => {
      const plan = planWake([sub({ failedCount })], now);
      expect(plan?.kind).toBe("retry");
      return plan!.at.getTime() - now.getTime();
    };
    expect([0, 1, 3, 10].map(wait)).toEqual([60_000, 60_000, 240_000, WAKE_RETRY_MAX_MS]);
    expect(WAKE_RETRY_MAX_MS).toBe(3_600_000);
    // 1, 2, 4, 8, 16, 32 e depois 60 min (R-24)
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((f) => retryDelayMs(f) / 60_000)).toEqual([
      1, 2, 4, 8, 16, 32, 60, 60,
    ]);
    // sem teto numérico, mesmo com um contador absurdo
    expect(retryDelayMs(10_000)).toBe(WAKE_RETRY_MAX_MS);
  });

  it("com várias assinaturas devidas vale a que menos falhou; uma faixa que chega antes ganha", () => {
    const now = at("2026-12-02T09:00:00Z");
    const plan = planWake(
      [sub({ id: "a", failedCount: 10 }), sub({ id: "b", failedCount: 3 })],
      now,
    );
    expect(plan).toEqual({ at: new Date(now.getTime() + 240_000), kind: "retry" });
    // a próxima faixa (3/12 às 8h) chega antes da nova tentativa de 60 min: vale a faixa
    const late = at("2026-12-03T07:30:00Z");
    expect(planWake([sub({ failedCount: 10 })], late)).toEqual({
      at: at("2026-12-03T08:00:00Z"),
      kind: "release",
    });
  });

  it("já avisada de tudo o que chegou, só resta a próxima faixa", () => {
    const now = at("2026-12-02T09:00:00Z");
    const plan = planWake([sub({ lastNotifiedPosition: 2 })], now);
    expect(plan).toEqual({ at: at("2026-12-03T08:00:00Z"), kind: "release" });
  });

  it("sem assinaturas, ou com todas as faixas já chegadas e avisadas, não há o que agendar", () => {
    expect(planWake([], at("2026-12-01T00:00:00Z"))).toBeNull();
    expect(planWake([sub({ lastNotifiedPosition: 3 })], at("2026-12-09T00:00:00Z"))).toBeNull();
  });
});

describe("queueBackend", () => {
  beforeEach(() => send.mockReset().mockResolvedValue({ messageId: "m" }));

  it("manda uma mensagem com atraso até pouco antes do instante e chave igual ao instante", async () => {
    const now = at("2026-12-01T07:00:00.400Z");
    const target = at("2026-12-01T08:00:00Z");
    await queueBackend.schedule(target, now);
    expect(send).toHaveBeenCalledOnce();
    const [topic, payload, options] = send.mock.calls[0]!;
    expect(topic).toBe(WAKE_TOPIC);
    expect(payload).toEqual({ at: "2026-12-01T08:00:00.000Z" }); // só o instante, nada da playlist
    // 1 h - 15 s, arredondado para baixo: a função sempre tem de esperar um resto, nunca o contrário
    expect(options.delaySeconds).toBe(3600 - WAKE_LEAD_MS / 1000 - 1);
    expect(now.getTime() + options.delaySeconds * 1000 + WAKE_LEAD_MS).toBeLessThanOrEqual(
      target.getTime(),
    );
    expect(options.idempotencyKey).toBe(`wake-${target.getTime()}`);
    expect(options.retentionSeconds).toBeGreaterThan(options.delaySeconds);
  });

  it("instante já próximo ou passado: atraso zero, nunca negativo", async () => {
    await queueBackend.schedule(at("2026-12-01T08:00:05Z"), at("2026-12-01T08:00:00Z"));
    await queueBackend.schedule(at("2026-12-01T07:00:00Z"), at("2026-12-01T08:00:00Z"));
    expect(send.mock.calls.map((c) => c[2].delaySeconds)).toEqual([0, 0]);
  });
});

describe("timerBackend", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(at("2026-12-01T07:00:00Z"));
    listPending.mockReset().mockResolvedValue([]);
    notifyReleases.mockReset().mockResolvedValue({ due: 0, sent: 0, failed: 0, gone: 0 });
  });
  afterEach(() => vi.useRealTimers());

  it("sem o agendador interno ligado, não agenda nada", async () => {
    await timerBackend.schedule(at("2026-12-01T08:00:00Z"), new Date());
    expect(vi.getTimerCount()).toBe(0);
    expect(defaultBackend()).toBeNull();
  });

  it("dispara no instante exato e para de existir ao desligar", async () => {
    const off = enableTimerWake();
    expect(defaultBackend()).toBe(timerBackend);
    await timerBackend.schedule(at("2026-12-01T07:30:00Z"), new Date());

    await vi.advanceTimersByTimeAsync(30 * 60_000 - 1);
    expect(notifyReleases).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(notifyReleases).toHaveBeenCalledOnce();

    await timerBackend.schedule(at("2026-12-01T09:00:00Z"), new Date());
    expect(vi.getTimerCount()).toBe(1);
    off();
    expect(vi.getTimerCount()).toBe(0);
    expect(defaultBackend()).toBeNull();
  });

  it("duas cópias do módulo (instrumentation e rotas) enxergam o mesmo temporizador (B5)", async () => {
    const copyA = await import("./wake");
    vi.resetModules();
    const copyB = await import("./wake");
    expect(copyB).not.toBe(copyA);
    expect(copyB.timerBackend).not.toBe(copyA.timerBackend);

    expect(copyB.defaultBackend()).toBeNull();
    const off = copyA.enableTimerWake();
    expect(copyB.defaultBackend()).toBe(copyB.timerBackend);

    // quem agenda é a cópia das rotas; o despertar dispara de verdade
    await copyB.timerBackend.schedule(at("2026-12-01T07:30:00Z"), new Date());
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(listPending).toHaveBeenCalled();

    off();
    expect(copyB.defaultBackend()).toBeNull();
    expect(copyA.defaultBackend()).toBeNull();
  });

  it("um instante mais cedo troca o temporizador; um mais tarde não o desfaz", async () => {
    const off = enableTimerWake();
    await timerBackend.schedule(at("2026-12-01T09:00:00Z"), new Date());
    await timerBackend.schedule(at("2026-12-01T08:00:00Z"), new Date());
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(notifyReleases).toHaveBeenCalledOnce();

    notifyReleases.mockClear();
    await timerBackend.schedule(at("2026-12-01T08:10:00Z"), new Date());
    await timerBackend.schedule(at("2026-12-01T09:00:00Z"), new Date());
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(notifyReleases).toHaveBeenCalledOnce();
    off();
  });
});

describe("ensureWake", () => {
  const backend = { name: "fake", schedule: vi.fn() };
  beforeEach(() => {
    backend.schedule.mockReset().mockResolvedValue(undefined);
    listPending.mockReset();
    recordNextWake.mockReset();
  });

  it("agenda o instante planejado e o registra para o /admin", async () => {
    listPending.mockResolvedValue([sub()]);
    const now = at("2026-11-30T12:00:00Z");
    const plan = await ensureWake(now, backend);
    expect(plan?.at).toEqual(at("2026-12-01T08:00:00Z"));
    expect(backend.schedule).toHaveBeenCalledWith(at("2026-12-01T08:00:00Z"), now);
    expect(recordNextWake).toHaveBeenCalledWith(now, "fake", at("2026-12-01T08:00:00Z"));
  });

  it("um instante além do que a fila segura vira um ponto de controle dentro do limite", async () => {
    listPending.mockResolvedValue([sub()]);
    const now = at("2026-10-01T00:00:00Z");
    await ensureWake(now, backend);
    expect(backend.schedule.mock.calls[0]![0]).toEqual(new Date(now.getTime() + WAKE_HORIZON_MS));
  });

  it("sem despertador ou sem o que esperar, não faz nada (nem consulta o banco sem despertador)", async () => {
    expect(await ensureWake(new Date(), null)).toBeNull();
    expect(listPending).not.toHaveBeenCalled();
    expect(recordNextWake).not.toHaveBeenCalled();
    listPending.mockResolvedValue([]);
    const now = new Date();
    expect(await ensureWake(now, backend)).toBeNull();
    expect(backend.schedule).not.toHaveBeenCalled();
    // Com despertador e nada a esperar, o /admin fica sabendo que não há despertar pendente.
    expect(recordNextWake).toHaveBeenCalledWith(now, "fake", null);
  });

  it("na Vercel o despertador padrão é a fila", () => {
    vercel.value = "1";
    expect(defaultBackend()).toBe(queueBackend);
    vercel.value = undefined;
  });

  it("wakeAfterChange nunca deixa o erro escapar (a mudança do criador já foi salva)", async () => {
    vercel.value = "1";
    listPending.mockRejectedValue(new Error("banco fora"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(wakeAfterChange()).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
    vercel.value = undefined;
  });
});

describe("sleepUntil e runWake: o aviso sai no instante, não antes", () => {
  const backend = { name: "fake", schedule: vi.fn() };
  let now: number;
  const clock = () => new Date(now);
  /** Um `setTimeout` que acorda 1 ms cedo na primeira vez, como o do Node pode: a espera tem de conferir o relógio. */
  const sleep = vi.fn(async (ms: number) => {
    now += sleep.mock.calls.length === 1 ? Math.max(0, ms - 1) : ms;
  });

  beforeEach(() => {
    now = at("2026-12-01T07:59:50Z").getTime();
    sleep.mockClear();
    backend.schedule.mockReset().mockResolvedValue(undefined);
    listPending.mockReset();
    notifyReleases.mockReset().mockResolvedValue({ due: 1, sent: 1, failed: 0, gone: 0 });
    recordRun.mockReset();
  });

  it("sleepUntil só volta quando o relógio chegou ao instante", async () => {
    await sleepUntil(at("2026-12-01T08:00:00Z"), clock, sleep);
    expect(now).toBeGreaterThanOrEqual(at("2026-12-01T08:00:00Z").getTime());
    expect(sleep.mock.calls.length).toBeGreaterThan(1); // acordou 1 ms cedo e esperou o resto
  });

  it("sleepUntil de um instante que já passou volta na hora", async () => {
    await sleepUntil(at("2026-12-01T07:00:00Z"), clock, sleep);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("espera a faixa que chega em instantes, avisa só depois dela e agenda a seguinte", async () => {
    listPending.mockResolvedValue([sub()]);
    let noticeAt = 0;
    notifyReleases.mockImplementation(async () => {
      noticeAt = now;
      return { due: 1, sent: 1, failed: 0, gone: 0 };
    });
    await runWake(clock, backend, sleep);
    expect(noticeAt).toBeGreaterThanOrEqual(at("2026-12-01T08:00:00Z").getTime());
    expect(noticeAt).toBeLessThan(at("2026-12-01T08:00:00Z").getTime() + 5);
    expect(backend.schedule).toHaveBeenCalledOnce();
    expect(recordRun).toHaveBeenCalledWith("wake", new Date(noticeAt), {
      due: 1,
      sent: 1,
      failed: 0,
      gone: 0,
    });
  });

  it("não espera por uma faixa distante: avisa o que há e reagenda", async () => {
    now = at("2026-12-01T07:00:00Z").getTime(); // 1 h antes
    listPending.mockResolvedValue([sub()]);
    await runWake(clock, backend, sleep);
    expect(sleep).not.toHaveBeenCalled();
    expect(notifyReleases).toHaveBeenCalledOnce();
    expect(backend.schedule).toHaveBeenCalledOnce();
  });

  it("não espera a nova tentativa de um aviso que falhou", async () => {
    now = at("2026-12-02T09:00:00Z").getTime();
    listPending.mockResolvedValue([sub({ lastNotifiedPosition: 0 })]);
    await runWake(clock, backend, sleep);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("o limite de espera cabe na função (a Hobby dá 300 s)", () => {
    expect(WAKE_MAX_WAIT_MS + 30_000).toBeLessThan(300_000);
    expect(WAKE_LEAD_MS).toBeLessThan(WAKE_MAX_WAIT_MS);
  });
});
