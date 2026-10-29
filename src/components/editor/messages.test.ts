import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDictionary, interpolate } from "@/i18n";
import { isEditorMessage, makeT, pickEditorMessages } from "./messages";

const dictionary = getDictionary("pt-BR") as Record<string, string>;
const DIR = import.meta.dirname;
// Os componentes do editor e as páginas da rota `/e/[token]` (que também pedem textos `editor.*`).
const ROUTE = path.resolve(DIR, "../../app/e/[token]");
const sources = [DIR, ROUTE].flatMap((dir) =>
  readdirSync(dir)
    .filter(
      (file) =>
        /\.(ts|tsx)$/.test(file) && !/\.test\.(ts|tsx)$/.test(file) && file !== "fixtures.ts",
    )
    .map((file) => ({
      file,
      client: dir === DIR,
      text: readFileSync(path.join(dir, file), "utf8"),
    })),
);

/** Tudo o que o editor pede ao tradutor: `t("chave")` e qualquer literal `"editor.…"` (cobre os `?:`). */
function usedKeys(clientOnly = false): Map<string, string> {
  const keys = new Map<string, string>();
  for (const { file, client, text } of sources) {
    if (clientOnly && !client) continue; // a página do servidor tem o seu próprio `t`
    for (const match of text.matchAll(/\bt\(\s*"([\w.]+)"/g)) keys.set(match[1]!, file);
    for (const match of text.matchAll(/"(editor\.[\w.]+)"/g)) keys.set(match[1]!, file);
  }
  return keys;
}

describe("as chaves que o editor usa", () => {
  const keys = usedKeys();

  it("o teste encontrou os componentes e as chaves (senão ele não prova nada)", () => {
    expect(sources.map((s) => s.file)).toContain("TrackEditor.tsx");
    expect(keys.size).toBeGreaterThan(60);
  });

  it("todas existem no dicionário", () => {
    const missing = [...keys]
      .filter(([key]) => !(key in dictionary))
      .map(([key, file]) => `${key} (${file})`);
    expect(missing).toEqual([]);
  });

  it("todas chegam ao editor: a página só repassa `editor.*` e as poucas de fora que a lista nomeia", () => {
    const outside = [...usedKeys(true)]
      .filter(([key]) => !isEditorMessage(key))
      .map(([key, file]) => `${key} (${file})`);
    expect(outside).toEqual([]);
  });

  it("nenhuma chave editor.* sobra sem uso (a 'preview' é da T46)", () => {
    const unused = Object.keys(dictionary).filter(
      (key) => key.startsWith("editor.") && !keys.has(key) && key !== "editor.preview",
    );
    expect(unused).toEqual([]);
  });
});

describe("makeT", () => {
  it("interpola como o `interpolate` do i18n", () => {
    const cases: [string, Record<string, string | number> | undefined][] = [
      ["Dia {n}", { n: 3 }],
      ["{a} e {b}", { a: "x", b: "y" }],
      ["sem variável", undefined],
      ["falta {n}", {}],
      ["valor com $& e {n}", { n: "{n} $& $1" }],
    ];
    for (const [text, vars] of cases) {
      const t = makeT({ "editor.day": text });
      expect(t("editor.day", vars), text).toBe(interpolate(text, vars));
    }
  });

  it("chave ausente aparece como a própria chave, sem lançar", () => {
    expect(makeT({})("editor.day", { n: 1 })).toBe("editor.day");
  });
});

describe("isEditorMessage", () => {
  it("só as chaves de editor.* e as nomeadas na lista", () => {
    for (const key of [
      "editor.publish",
      "editor.a.b",
      "app.brand",
      "open.copied",
      "open.copyFailed",
    ]) {
      expect(isEditorMessage(key), key).toBe(true);
    }
    for (const key of [
      "editor",
      "editors.x",
      "edit.x",
      "xeditor.x",
      "open.copy",
      "app.name",
      "listener.today",
      "",
    ]) {
      expect(isEditorMessage(key), key).toBe(false);
    }
  });
});

describe("pickEditorMessages", () => {
  const picked = pickEditorMessages(dictionary);

  it("leva editor.* e as de fora que o editor usa", () => {
    expect(picked["editor.publish"]).toBe(dictionary["editor.publish"]);
    expect(picked["app.brand"]).toBe("sereno");
    expect(picked["open.copied"]).toBe(dictionary["open.copied"]);
  });

  it("não leva o resto do dicionário (a página do ouvinte, o calendário, o push)", () => {
    for (const key of [
      "listener.today",
      "listener.noteRevealing",
      "ics.summary",
      "push.title",
      "home.title",
    ]) {
      expect(picked).not.toHaveProperty(key);
    }
  });
});
