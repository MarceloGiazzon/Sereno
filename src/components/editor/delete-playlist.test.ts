import { describe, expect, it } from "vitest";
import { canDelete } from "./delete-playlist";

describe("canDelete", () => {
  it("com título, só depois de digitá-lo igual", () => {
    expect(canDelete("Dezembro", "")).toBe(false);
    expect(canDelete("Dezembro", "Dezembr")).toBe(false);
    expect(canDelete("Dezembro", "Dezembro")).toBe(true);
  });

  it("maiúsculas contam: é a prova de que a pessoa leu o título", () => {
    expect(canDelete("Dezembro", "dezembro")).toBe(false);
  });

  it("espaços nas pontas não contam, os do meio sim", () => {
    expect(canDelete("Dezembro", "  Dezembro \n")).toBe(true);
    expect(canDelete("  Doze canções ", "Doze canções")).toBe(true);
    expect(canDelete("Doze canções", "Doze  canções")).toBe(false);
  });

  it("o acento vale igual composto ou decomposto (como o teclado do celular o digita)", () => {
    const composed = "Canção";
    const decomposed = "Cana̧ão".normalize("NFD").replace("ç", "ç");
    expect(canDelete(composed, composed.normalize("NFD"))).toBe(true);
    expect(canDelete(composed.normalize("NFD"), composed)).toBe(true);
    expect(decomposed).toBeTypeOf("string");
  });

  it("rascunho sem título: não há o que digitar", () => {
    expect(canDelete("", "")).toBe(true);
    expect(canDelete("   ", "")).toBe(true);
  });
});
