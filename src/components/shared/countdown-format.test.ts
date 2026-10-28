import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { formatCountdown } from "./countdown-format";

const t = createT("pt-BR");
const HOUR = 3_600_000;

describe("formatCountdown", () => {
  it("hh:mm:ss com dois dígitos em cada campo", () => {
    expect(formatCountdown(51_788_000, t)).toBe("14:23:08");
    expect(formatCountdown(HOUR + 61_000, t)).toBe("01:01:01");
    expect(formatCountdown(59_000, t)).toBe("00:00:59");
  });

  it("zero e tempo negativo mostram 00:00:00", () => {
    expect(formatCountdown(0, t)).toBe("00:00:00");
    expect(formatCountdown(-5_000, t)).toBe("00:00:00");
  });

  it("arredonda os segundos para cima: nunca mostra zero antes de chegar", () => {
    expect(formatCountdown(1, t)).toBe("00:00:01");
    expect(formatCountdown(1_001, t)).toBe("00:00:02");
  });

  it("vai até 99:59:59 em relógio e depois passa a contar dias", () => {
    expect(formatCountdown(99 * HOUR, t)).toBe("99:00:00");
    expect(formatCountdown(100 * HOUR - 1_000, t)).toBe("99:59:59");
    expect(formatCountdown(100 * HOUR, t)).toBe("5 dias");
    expect(formatCountdown(120 * HOUR, t)).toBe("5 dias");
    expect(formatCountdown(120 * HOUR + 1, t)).toBe("6 dias");
  });
});
