import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const notifyReleases = vi.fn();
// O agendador só liga o aviso ao relógio: o aviso em si é testado à parte, com o banco.
vi.mock("./notify-releases", () => ({
  notifyReleases: (...args: unknown[]) => notifyReleases(...args),
}));

const revalidateLinks = vi.fn();
vi.mock("./revalidate-links", () => ({
  revalidateLinks: (...args: unknown[]) => revalidateLinks(...args),
}));

const recordRun = vi.fn();
vi.mock("./health", () => ({ recordRun: (...args: unknown[]) => recordRun(...args) }));

const ensureWake = vi.fn();
const disableWake = vi.fn();
const enableTimerWake = vi.fn(() => disableWake);
vi.mock("./wake", () => ({
  ensureWake: (...args: unknown[]) => ensureWake(...args),
  enableTimerWake: () => enableTimerWake(),
}));

import { singleFlight, startScheduler } from "./scheduler";

const FIVE_MINUTES = 5 * 60 * 1000;
const SIX_HOURS = 6 * 60 * 60 * 1000;

describe("singleFlight", () => {
  it("roda o trabalho e diz que rodou", async () => {
    const job = vi.fn(() => Promise.resolve());
    expect(await singleFlight("t", job)()).toBe(true);
    expect(job).toHaveBeenCalledOnce();
  });

  it("não sobrepõe: enquanto uma execução não termina, as outras são puladas", async () => {
    let finish!: () => void;
    const job = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const run = singleFlight("t", job);

    const first = run();
    expect(await run()).toBe(false);
    expect(await run()).toBe(false);
    expect(job).toHaveBeenCalledOnce();

    finish();
    expect(await first).toBe(true);
    // Terminou: a próxima roda.
    const second = run();
    finish();
    expect(await second).toBe(true);
    expect(job).toHaveBeenCalledTimes(2);
  });

  it("um erro é registrado, não escapa, e libera a trava", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const job = vi.fn().mockRejectedValueOnce(new Error("banco fora")).mockResolvedValue(undefined);
    const run = singleFlight("notify", job);

    await expect(run()).resolves.toBe(true);
    expect(error).toHaveBeenCalledOnce();
    expect(String(error.mock.calls[0]![0])).toContain("notify");
    await expect(run()).resolves.toBe(true);
    expect(job).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});

describe("startScheduler", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T11:00:00Z"));
    notifyReleases.mockReset().mockResolvedValue({ due: 0, sent: 0, failed: 0, gone: 0 });
    recordRun.mockReset();
    revalidateLinks.mockReset().mockResolvedValue({ checked: 0 });
    ensureWake.mockReset().mockResolvedValue(null);
    disableWake.mockReset();
    enableTimerWake.mockClear();
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("não roda na hora; roda a cada 5 minutos com o relógio daquele instante", async () => {
    const stop = startScheduler();
    expect(notifyReleases).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(FIVE_MINUTES - 1);
    expect(notifyReleases).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(notifyReleases).toHaveBeenCalledTimes(1);
    expect(notifyReleases.mock.calls[0]![0]).toEqual(new Date("2026-12-01T11:05:00Z"));
    // Cada execução fica registrada para o /admin (T65), com o instante e o resultado dela.
    expect(recordRun).toHaveBeenCalledWith("interval", new Date("2026-12-01T11:05:00Z"), {
      due: 0,
      sent: 0,
      failed: 0,
      gone: 0,
    });

    await vi.advanceTimersByTimeAsync(FIVE_MINUTES);
    expect(notifyReleases).toHaveBeenCalledTimes(2);
    expect(notifyReleases.mock.calls[1]![0]).toEqual(new Date("2026-12-01T11:10:00Z"));
    stop();
  });

  it("liga o despertar exato, agenda o primeiro na partida e o desliga ao parar", async () => {
    const stop = startScheduler();
    expect(enableTimerWake).toHaveBeenCalledOnce();
    expect(ensureWake).toHaveBeenCalledOnce();
    expect(ensureWake.mock.calls[0]![0]).toEqual(new Date("2026-12-01T11:00:00Z"));

    // A cada 5 minutos, depois de avisar, refaz o encadeamento (rede de segurança).
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES);
    expect(ensureWake).toHaveBeenCalledTimes(2);
    expect(ensureWake.mock.calls[1]![0]).toEqual(new Date("2026-12-01T11:05:00Z"));

    expect(disableWake).not.toHaveBeenCalled();
    stop();
    expect(disableWake).toHaveBeenCalledOnce();
  });

  it("uma execução lenta não é sobreposta pela seguinte", async () => {
    let finish!: () => void;
    notifyReleases.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const stop = startScheduler();

    await vi.advanceTimersByTimeAsync(FIVE_MINUTES);
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES * 3);
    expect(notifyReleases).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES);
    expect(notifyReleases).toHaveBeenCalledTimes(2);
    stop();
  });

  it("a checagem de links roda a cada 6 horas, com o relógio daquele instante, não na hora", async () => {
    const stop = startScheduler();
    await vi.advanceTimersByTimeAsync(SIX_HOURS - 1);
    expect(revalidateLinks).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revalidateLinks).toHaveBeenCalledTimes(1);
    expect(revalidateLinks.mock.calls[0]![0]).toEqual(new Date("2026-12-01T17:00:00Z"));
    await vi.advanceTimersByTimeAsync(SIX_HOURS);
    expect(revalidateLinks).toHaveBeenCalledTimes(2);
    stop();
  });

  it("uma checagem lenta não é sobreposta, e não trava o aviso de liberação", async () => {
    let finish!: () => void;
    revalidateLinks.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const stop = startScheduler();
    await vi.advanceTimersByTimeAsync(SIX_HOURS);
    const notifiedBefore = notifyReleases.mock.calls.length;
    await vi.advanceTimersByTimeAsync(FIVE_MINUTES * 2);
    expect(notifyReleases.mock.calls.length).toBe(notifiedBefore + 2);
    expect(revalidateLinks).toHaveBeenCalledTimes(1);
    // Passam mais 6 horas com a primeira ainda em andamento: a segunda é pulada.
    await vi.advanceTimersByTimeAsync(SIX_HOURS);
    expect(revalidateLinks).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(SIX_HOURS);
    expect(revalidateLinks).toHaveBeenCalledTimes(2);
    stop();
  });

  it("os intervalos não mantêm o processo vivo sozinhos", () => {
    const spy = vi.spyOn(globalThis, "setInterval");
    const stop = startScheduler();
    expect(spy.mock.results).toHaveLength(2);
    for (const result of spy.mock.results) {
      expect((result.value as { hasRef(): boolean }).hasRef()).toBe(false);
    }
    stop();
  });

  it("a função devolvida para o agendador", async () => {
    const stop = startScheduler();
    stop();
    await vi.advanceTimersByTimeAsync(SIX_HOURS);
    expect(notifyReleases).not.toHaveBeenCalled();
    expect(revalidateLinks).not.toHaveBeenCalled();
  });
});
