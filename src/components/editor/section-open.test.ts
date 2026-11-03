import { describe, expect, it } from "vitest";
import { nextOpen } from "./section-open";

describe("nextOpen", () => {
  it("o erro que aparece (falso → verdadeiro) abre a seção", () => {
    expect(nextOpen({ open: false, prevForce: false, force: true })).toBe(true);
    expect(nextOpen({ open: true, prevForce: false, force: true })).toBe(true);
  });

  it("o erro que some (verdadeiro → falso) não fecha o que estava aberto, nem abre o que estava fechado", () => {
    // digitar apaga o erro: a seção com o campo focado continua aberta (B2)
    expect(nextOpen({ open: true, prevForce: true, force: false })).toBe(true);
    expect(nextOpen({ open: false, prevForce: true, force: false })).toBe(false);
  });

  it("sem mudança, vale o que a pessoa deixou, inclusive fechada com o erro ainda ativo", () => {
    expect(nextOpen({ open: false, prevForce: true, force: true })).toBe(false);
    expect(nextOpen({ open: true, prevForce: true, force: true })).toBe(true);
    expect(nextOpen({ open: false, prevForce: false, force: false })).toBe(false);
    expect(nextOpen({ open: true, prevForce: false, force: false })).toBe(true);
  });
});
