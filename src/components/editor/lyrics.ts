// A letra e a tradução no editor, sem React: quais idiomas oferecer, como o nome de cada um aparece e o
// que é mandado ao servidor. O servidor guarda `{ lang, body }` por tipo de texto (letra, tradução);
// um corpo em branco apaga o texto, e por isso um idioma escolhido sem texto fica só na tela.

import { langLabel } from "../listener/format";

/**
 * Os idiomas oferecidos (códigos de uma parte só; o nome vem do `Intl.DisplayNames`). Uma letra já
 * guardada em outro idioma continua escolhível: ver `languageChoices`.
 */
export const LYRIC_LANGUAGES: readonly string[] = [
  "pt",
  "es",
  "en",
  "fr",
  "it",
  "de",
  "ca",
  "ja",
  "ko",
  "ru",
];

/** `pt-BR` → `pt`. */
export const primaryLanguage = (lang: string): string => (lang.split("-")[0] ?? lang).toLowerCase();

/** Os idiomas da lista, mais o de `selected` quando não está nela (uma letra guardada como `sw`, por exemplo). */
export function languageChoices(selected: string): string[] {
  const code = primaryLanguage(selected);
  return code === "" || LYRIC_LANGUAGES.includes(code)
    ? [...LYRIC_LANGUAGES]
    : [...LYRIC_LANGUAGES, code];
}

/** O idioma da letra quando ainda não há nenhum guardado nem escolhido: o da interface, se for oferecido. */
export function defaultLanguage(locale: string): string {
  const code = primaryLanguage(locale);
  return LYRIC_LANGUAGES.includes(code) ? code : (LYRIC_LANGUAGES[0] ?? "pt");
}

/**
 * O nome de um idioma na língua da interface ("Espanhol"). Um código que o `Intl` não conhece, ou um
 * navegador sem `Intl.DisplayNames`, cai no código em maiúsculas ("ES"), o mesmo da aba do ouvinte.
 */
export function createLanguageNamer(locale: string): (code: string) => string {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([locale], { type: "language" });
  } catch {
    names = null;
  }
  return (code) => {
    try {
      const name = names?.of(code);
      if (name && name.toLowerCase() !== code.toLowerCase()) {
        return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
      }
    } catch {
      // código que o Intl recusa
    }
    return langLabel(code);
  };
}

/** O que o servidor recebe: o texto com o idioma, ou `null` (apagar) quando o corpo está em branco. */
export function textPatch(lang: string, body: string): { lang: string; body: string } | null {
  return body.trim() === "" ? null : { lang, body };
}

/** A cifra não leva idioma: o servidor recebe só o corpo, ou `null` (apagar) quando está em branco. */
export function chordsPatch(body: string): { body: string } | null {
  return body.trim() === "" ? null : { body };
}

/** O contador de caracteres só aparece perto do limite: acima dele o navegador corta o que foi colado. */
export const showTextCount = (length: number, max: number): boolean => length >= max * 0.8;
