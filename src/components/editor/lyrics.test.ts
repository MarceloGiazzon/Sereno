import { describe, expect, it } from "vitest";
import { MAX_TRACK_TEXT } from "@/core/limits";
import {
  chordsPatch,
  LYRIC_LANGUAGES,
  createLanguageNamer,
  defaultLanguage,
  languageChoices,
  primaryLanguage,
  showTextCount,
  textPatch,
} from "./lyrics";

describe("primaryLanguage", () => {
  it("fica com a primeira parte, em minúsculas", () => {
    expect(primaryLanguage("pt-BR")).toBe("pt");
    expect(primaryLanguage("ES")).toBe("es");
    expect(primaryLanguage("zh-Hant-TW")).toBe("zh");
    expect(primaryLanguage("")).toBe("");
  });
});

describe("languageChoices", () => {
  it("a lista fixa quando o idioma é dela ou não há idioma", () => {
    expect(languageChoices("")).toEqual(LYRIC_LANGUAGES);
    expect(languageChoices("pt-BR")).toEqual(LYRIC_LANGUAGES);
    expect(languageChoices("es")).toEqual(LYRIC_LANGUAGES);
  });

  it("acrescenta no fim o idioma guardado que não está na lista", () => {
    expect(languageChoices("sw")).toEqual([...LYRIC_LANGUAGES, "sw"]);
    expect(languageChoices("zh-Hant")).toEqual([...LYRIC_LANGUAGES, "zh"]);
  });

  it("não devolve a lista original (quem chama pode alterar a cópia)", () => {
    expect(languageChoices("")).not.toBe(LYRIC_LANGUAGES);
  });

  it("não repete código na lista", () => {
    expect(new Set(LYRIC_LANGUAGES).size).toBe(LYRIC_LANGUAGES.length);
  });
});

describe("defaultLanguage", () => {
  it("o idioma da interface, se for oferecido", () => {
    expect(defaultLanguage("pt-BR")).toBe("pt");
    expect(defaultLanguage("es")).toBe("es");
    expect(defaultLanguage("en-US")).toBe("en");
  });

  it("senão o primeiro da lista", () => {
    expect(defaultLanguage("xx")).toBe("pt");
    expect(defaultLanguage("")).toBe("pt");
  });
});

describe("createLanguageNamer", () => {
  it("dá o nome na língua da interface, com a inicial maiúscula", () => {
    const name = createLanguageNamer("pt-BR");
    expect(name("pt")).toBe("Português");
    expect(name("es")).toBe("Espanhol");
    expect(name("en")).toBe("Inglês");
    expect(name("ja")).toBe("Japonês");
  });

  it("segue o idioma da interface", () => {
    expect(createLanguageNamer("en")("es")).toBe("Spanish");
    expect(createLanguageNamer("es")("pt")).toBe("Portugués");
  });

  it("código desconhecido ou inválido cai no código em maiúsculas, sem lançar", () => {
    const name = createLanguageNamer("pt-BR");
    expect(name("qq")).toBe("QQ");
    expect(name("!!")).toBe("!!");
    expect(name("")).toBe("");
    expect(name("pt-BR-xx-yy-zz-aa-bb-cc")).toBeTypeOf("string");
  });

  it("locale inválido não derruba: cai no código", () => {
    expect(createLanguageNamer("não é locale")("es")).toBe("ES");
  });
});

describe("textPatch", () => {
  it("com texto: idioma e texto como foram dados (sem aparar)", () => {
    expect(textPatch("es", "  Hola\n")).toEqual({ lang: "es", body: "  Hola\n" });
  });

  it("em branco (vazio, espaços, quebras): null, que apaga o texto", () => {
    for (const body of ["", " ", "\n\n", " \t \n"]) expect(textPatch("es", body)).toBeNull();
  });
});

describe("showTextCount", () => {
  it("só a partir de 80% do limite", () => {
    expect(showTextCount(0, MAX_TRACK_TEXT)).toBe(false);
    expect(showTextCount(7999, MAX_TRACK_TEXT)).toBe(false);
    expect(showTextCount(8000, MAX_TRACK_TEXT)).toBe(true);
    expect(showTextCount(MAX_TRACK_TEXT, MAX_TRACK_TEXT)).toBe(true);
  });
});

describe("chordsPatch", () => {
  it("manda só o corpo, sem idioma e sem aparar a cifra (o recuo importa)", () => {
    expect(chordsPatch("  [C]Hola\n")).toEqual({ body: "  [C]Hola\n" });
  });

  it("corpo em branco apaga", () => {
    for (const body of ["", " ", "\n\n", " \t \n"]) expect(chordsPatch(body)).toBeNull();
  });
});
