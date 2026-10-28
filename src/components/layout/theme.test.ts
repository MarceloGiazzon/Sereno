import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from "./theme";

// Executa o script de verdade (ele roda no <head>, antes da hidratação) com um `document` falso.
function run(stored: string | null | "throws") {
  const dataset: Record<string, string> = {};
  const localStorage = {
    getItem(key: string) {
      if (stored === "throws") throw new Error("SecurityError");
      return key === THEME_STORAGE_KEY ? stored : "valor-da-chave-errada";
    },
  };
  const document = { documentElement: { dataset } };
  runInNewContext(THEME_INIT_SCRIPT, { localStorage, document });
  return dataset.theme;
}

describe("THEME_INIT_SCRIPT", () => {
  it("aplica o tema salvo", () => {
    expect(run("dark")).toBe("dark");
    expect(run("light")).toBe("light");
  });

  it("sem valor salvo, deixa o tema automático", () => {
    expect(run(null)).toBeUndefined();
  });

  it("ignora valores que não sejam light ou dark (o CSS só conhece esses dois)", () => {
    for (const junk of ["auto", "", "DARK", "dark ", "<script>", 'x" onload="y'])
      expect(run(junk)).toBeUndefined();
  });

  it("lê a chave certa do armazenamento", () => {
    expect(THEME_STORAGE_KEY).toBe("sereno-theme");
  });

  it("não quebra quando o armazenamento está bloqueado", () => {
    expect(() => run("throws")).not.toThrow();
    expect(run("throws")).toBeUndefined();
  });

  it("não depende de nada além de localStorage e document", () => {
    expect(() => runInNewContext(THEME_INIT_SCRIPT, {})).not.toThrow();
  });
});
