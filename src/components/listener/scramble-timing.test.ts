import { describe, expect, it } from "vitest";
import {
  JITTER_MS,
  MAX_WAIT_MS,
  METER_CAP,
  meterTick,
  meterValue,
  RELEASE_GRACE_MS,
  RELEASE_HOLD_MS,
  RELEASE_SLIDE_MS,
  SLIDE_MAX_MS,
  SLIDE_MIN_MS,
  slideDuration,
  MIN_WAIT_MS,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
  retryWait,
  unitRandom,
  waitUntil,
} from "./scramble-timing";

const NOW = Date.UTC(2026, 11, 2, 12);
const at = (ms: number) => new Date(NOW + ms).toISOString();

describe("slideDuration (T64)", () => {
  it("metade do tempo até o próximo passo: a peça para antes de o seguinte chegar", () => {
    expect(slideDuration(at(4000), NOW)).toBe(2000);
    expect(slideDuration(at(30_000), NOW)).toBe(15_000);
  });

  it("dia de 24 h: os passos vêm com horas de folga e vale o teto de sempre (45 s)", () => {
    expect(slideDuration(at(48 * 60_000), NOW)).toBe(SLIDE_MAX_MS);
    expect(SLIDE_MAX_MS).toBe(45_000);
  });

  it("passos muito juntos (ou no passado) não deixam o deslize sumir: piso de 400 ms", () => {
    expect(slideDuration(at(500), NOW)).toBe(SLIDE_MIN_MS);
    expect(slideDuration(at(-5000), NOW)).toBe(SLIDE_MIN_MS);
  });

  it("sem próximo passo é a liberação; data inválida, o teto", () => {
    expect(slideDuration(null, NOW)).toBe(RELEASE_SLIDE_MS);
    expect(slideDuration("ontem", NOW)).toBe(SLIDE_MAX_MS);
  });
});

describe("meterValue e meterTick (T64)", () => {
  const release = NOW + 100_000;

  it("anda em linha reta do último progresso do servidor até a liberação", () => {
    expect(meterValue(0.5, NOW, release, NOW)).toBe(0.5);
    expect(meterValue(0.5, NOW, release, NOW + 50_000)).toBeCloseTo(0.75);
    expect(meterValue(0.2, NOW, release, NOW + 25_000)).toBeCloseTo(0.4);
  });

  it("nunca abaixo do progresso recebido, nem com o relógio voltando", () => {
    expect(meterValue(0.5, NOW, release, NOW - 10_000)).toBe(0.5);
  });

  it("nunca chega a 100% sozinha: só o servidor completa o bilhete", () => {
    expect(meterValue(0.5, NOW, release, release)).toBe(METER_CAP);
    expect(meterValue(0.5, NOW, release, release + 60_000)).toBe(METER_CAP);
    expect(meterValue(0.9, release, release, release)).toBe(METER_CAP);
  });

  it("uns 400 passos até a liberação, entre 250 ms e 30 s", () => {
    expect(meterTick(NOW, NOW + 400_000)).toBe(1000);
    expect(meterTick(NOW, NOW + 10_000)).toBe(250);
    expect(meterTick(NOW, NOW + 24 * 3_600_000)).toBe(30_000);
  });
});

describe("RELEASE_GRACE_MS", () => {
  it("a contagem espera a busca com folga, o deslize e a pausa do bilhete inteiro, com sobra", () => {
    expect(RELEASE_GRACE_MS).toBeGreaterThan(JITTER_MS + RELEASE_SLIDE_MS + RELEASE_HOLD_MS);
  });
});

describe("waitUntil", () => {
  it("espera até o instante do próximo estado, medido pelo relógio do servidor", () => {
    expect(waitUntil(at(10_000), NOW, 0)).toBe(10_000);
    expect(waitUntil(at(90_000), NOW, 0)).toBe(90_000);
  });

  it("soma a folga aleatória, de 0 a 3 s", () => {
    expect(waitUntil(at(10_000), NOW, 0.5)).toBe(10_000 + JITTER_MS / 2);
    expect(waitUntil(at(10_000), NOW, 0.999)).toBeLessThan(10_000 + JITTER_MS);
  });

  it("nunca espera menos que o mínimo, nem com o instante no passado", () => {
    expect(waitUntil(at(200), NOW, 0)).toBe(MIN_WAIT_MS);
    expect(waitUntil(at(0), NOW, 0)).toBe(MIN_WAIT_MS);
    expect(waitUntil(at(-60_000), NOW, 0)).toBe(MIN_WAIT_MS);
  });

  it("a folga só conta quando soma além do mínimo", () => {
    expect(waitUntil(at(0), NOW, 0.9)).toBe(0.9 * JITTER_MS); // vencido agora: 2,7 s
    expect(waitUntil(at(0), NOW, 0.1)).toBe(MIN_WAIT_MS); // 0,3 s: sobe para o mínimo
    expect(waitUntil(at(-60_000), NOW, 0.9)).toBe(MIN_WAIT_MS); // vencido há 1 min
  });

  it("o relógio do aparelho não conta: só a hora do servidor estimada", () => {
    // O aparelho está uma hora adiantado, mas o chamador já somou a diferença: 10 s continuam 10 s.
    expect(waitUntil(at(10_000), NOW, 0)).toBe(10_000);
    // Se usasse a hora do aparelho (uma hora à frente), o resultado cairia no mínimo.
    expect(waitUntil(at(10_000), NOW + 3_600_000, 0)).toBe(MIN_WAIT_MS);
  });

  it("limita ao máximo do setTimeout", () => {
    expect(waitUntil(at(10 * 365 * 86_400_000), NOW, 0)).toBe(MAX_WAIT_MS);
  });

  it("data inválida: tenta de novo daqui a pouco, nunca NaN", () => {
    expect(waitUntil("não é data", NOW, 0)).toBe(RETRY_BASE_MS);
    expect(waitUntil("", NOW, 0)).toBe(RETRY_BASE_MS);
  });
});

describe("retryWait", () => {
  it("dobra a cada falha seguida", () => {
    expect(retryWait(1, 0)).toBe(RETRY_BASE_MS);
    expect(retryWait(2, 0)).toBe(2 * RETRY_BASE_MS);
    expect(retryWait(3, 0)).toBe(4 * RETRY_BASE_MS);
  });

  it("para num minuto, por mais falhas que haja", () => {
    expect(retryWait(5, 0)).toBe(RETRY_MAX_MS);
    expect(retryWait(1000, 0)).toBe(RETRY_MAX_MS);
  });

  it("acrescenta a folga aleatória", () => {
    expect(retryWait(1, 0.5)).toBe(RETRY_BASE_MS + JITTER_MS / 2);
    expect(retryWait(1000, 0.5)).toBe(RETRY_MAX_MS + JITTER_MS / 2);
  });

  it("zero ou negativo conta como a primeira falha", () => {
    expect(retryWait(0, 0)).toBe(RETRY_BASE_MS);
    expect(retryWait(-3, 0)).toBe(RETRY_BASE_MS);
  });
});

describe("unitRandom", () => {
  it("fica em [0, 1) e não é constante", () => {
    const values = Array.from({ length: 200 }, () => unitRandom());
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(values).size).toBeGreaterThan(150);
  });
});
