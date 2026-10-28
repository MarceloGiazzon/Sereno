import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { formatCountdown, nextTickDelay, refreshRetryDelay } from "./countdown-format";

const t = createT("pt-BR");
const days = (n: number) => t("listener.days", { n });
const fmt = (ms: number) => formatCountdown(ms, days);
const HOUR = 3_600_000;

describe("formatCountdown", () => {
  it("hh:mm:ss com dois dígitos em cada campo", () => {
    expect(fmt(51_788_000)).toBe("14:23:08");
    expect(fmt(HOUR + 61_000)).toBe("01:01:01");
    expect(fmt(59_000)).toBe("00:00:59");
  });

  it("zero e tempo negativo mostram 00:00:00", () => {
    expect(fmt(0)).toBe("00:00:00");
    expect(fmt(-5_000)).toBe("00:00:00");
  });

  it("arredonda os segundos para cima: nunca mostra zero antes de chegar", () => {
    expect(fmt(1)).toBe("00:00:01");
    expect(fmt(1_001)).toBe("00:00:02");
  });

  it("vai até 99:59:59 em relógio e depois passa a contar dias", () => {
    expect(fmt(99 * HOUR)).toBe("99:00:00");
    expect(fmt(100 * HOUR - 1_000)).toBe("99:59:59");
    expect(fmt(100 * HOUR)).toBe("5 dias");
    expect(fmt(120 * HOUR)).toBe("5 dias");
    expect(fmt(120 * HOUR + 1)).toBe("6 dias");
  });

  it("horário inválido conta como zero, nunca NaN:NaN:NaN", () => {
    expect(fmt(Number.NaN)).toBe("00:00:00");
    expect(fmt(Number.POSITIVE_INFINITY)).toBe("00:00:00");
    expect(fmt(Number.NEGATIVE_INFINITY)).toBe("00:00:00");
  });

  it("o texto dos dias vem de quem chama (a função `t` não chega ao cliente)", () => {
    expect(formatCountdown(150 * HOUR, (n) => `${n}d`)).toBe("7d");
  });
});

describe("nextTickDelay", () => {
  it("espera até o número mudar, que é quando ms cruza um múltiplo de 1000", () => {
    // 4500 ms mostram "5"; o "4" aparece em 4000 ms, 500 ms depois (mais a folga de 10 ms).
    expect(nextTickDelay(4_500)).toBe(510);
    expect(nextTickDelay(4_001)).toBe(11);
  });

  it("em cima de um múltiplo, espera o segundo inteiro", () => {
    expect(nextTickDelay(4_000)).toBe(1_010);
    expect(nextTickDelay(1_000)).toBe(1_010);
  });

  it("depois de esperar, o número mostrado é o seguinte (nunca o mesmo duas vezes)", () => {
    for (const ms of [1, 999, 1_000, 1_001, 4_000, 4_500, 59_999, 51_788_123]) {
      const shown = fmt(ms);
      expect(fmt(ms - nextTickDelay(ms))).not.toBe(shown);
    }
  });

  it("a espera fica entre a folga e um segundo mais a folga", () => {
    for (const ms of [1, 500, 999, 1_000, 123_456_789]) {
      const delay = nextTickDelay(ms);
      expect(delay).toBeGreaterThan(10);
      expect(delay).toBeLessThanOrEqual(1_010);
    }
  });

  it("aguenta tempo negativo sem devolver espera negativa", () => {
    expect(nextTickDelay(-250)).toBeGreaterThan(0);
  });
});

describe("nextTickDelay com valor inválido", () => {
  it("não devolve NaN (setTimeout(NaN) dispararia em laço)", () => {
    expect(nextTickDelay(Number.NaN)).toBe(1000);
    expect(nextTickDelay(Number.POSITIVE_INFINITY)).toBe(1000);
  });
});

describe("refreshRetryDelay", () => {
  it("começa em 8 s e dobra até 1 minuto", () => {
    expect([1, 2, 3, 4, 5, 6].map(refreshRetryDelay)).toEqual([
      8_000, 16_000, 32_000, 60_000, 60_000, 60_000,
    ]);
  });

  it("não passa de 1 minuto mesmo com muitas tentativas, e trata 0 como a primeira", () => {
    expect(refreshRetryDelay(10_000)).toBe(60_000);
    expect(refreshRetryDelay(0)).toBe(8_000);
  });
});
