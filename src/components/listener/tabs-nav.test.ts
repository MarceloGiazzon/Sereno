import { describe, expect, it } from "vitest";
import { nextTabIndex } from "./tabs-nav";

describe("nextTabIndex", () => {
  it("seta para a direita avança e dá a volta no fim", () => {
    expect(nextTabIndex("ArrowRight", 0, 2)).toBe(1);
    expect(nextTabIndex("ArrowRight", 1, 2)).toBe(0);
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
  });

  it("seta para a esquerda recua e dá a volta no começo", () => {
    expect(nextTabIndex("ArrowLeft", 1, 2)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 2)).toBe(1);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
  });

  it("Home e End vão às pontas", () => {
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
  });

  it("outras teclas não mexem (e o navegador segue com o que faria)", () => {
    for (const key of ["Enter", " ", "Tab", "ArrowUp", "ArrowDown", "a"]) {
      expect(nextTabIndex(key, 0, 2)).toBeNull();
    }
  });

  it("com Alt, Ctrl, Cmd ou Shift não mexe: são atalhos do navegador (voltar, ir ao topo…)", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "Home", "End"]) {
      for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
        expect(nextTabIndex(key, 0, 2, { [modifier]: true }), `${modifier}+${key}`).toBeNull();
      }
    }
  });

  it("modificadores desligados (como vêm num KeyboardEvent) não atrapalham", () => {
    const plain = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
    expect(nextTabIndex("ArrowRight", 0, 2, plain)).toBe(1);
  });

  it("sem abas não há para onde ir", () => {
    expect(nextTabIndex("ArrowRight", 0, 0)).toBeNull();
    expect(nextTabIndex("End", 0, 0)).toBeNull();
  });
});
