import { messages as en } from "./en";
import { messages as es } from "./es";
import { messages as ptBR, type Dictionary, type MessageKey } from "./pt-BR";

export type { Dictionary, MessageKey };

export const LOCALES = ["pt-BR", "es", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "pt-BR";
/** Cookie com a língua escolhida pela pessoa; vale mais que o `Accept-Language`. */
export const LOCALE_COOKIE = "sereno_locale";

const dictionaries: Record<Locale, Dictionary> = { "pt-BR": ptBR, es, en };

/**
 * Línguas que a interface realmente tem. Um dicionário que reexporta o próprio objeto do pt-BR não
 * conta: declarar `<html lang="en">` sobre texto em português engana leitores de tela (voz errada)
 * e o tradutor do navegador (não oferece traduzir).
 */
export const AVAILABLE_LOCALES: readonly Locale[] = LOCALES.filter(
  (locale) => locale === DEFAULT_LOCALE || dictionaries[locale] !== ptBR,
);

export type TranslateVars = Record<string, string | number>;
/** Só traduzir. É o que o Editor monta no navegador a partir das mensagens que recebeu. */
export type Translate = (key: MessageKey, vars?: TranslateVars) => string;
/** O `t` do servidor também sabe a língua: o rodapé a lê para marcar a escolhida no seletor. */
export type TFunction = Translate & { readonly locale: Locale };

/** `pt`, `pt-PT` e `PT-br` viram `pt-BR`; `es-MX` vira `es`; o que não existe dá `null`. */
function matchLocale(tag: string): Locale | null {
  const language = tag.trim().toLowerCase().split("-")[0];
  if (language === "pt") return "pt-BR";
  if (language === "es") return "es";
  if (language === "en") return "en";
  return null;
}

function cookieValue(header: string, name: string): string | null {
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1 || part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

/** Os 20 primeiros idiomas, do mais para o menos preferido (`q` maior primeiro; empate fica na ordem). */
function acceptedLanguages(header: string): string[] {
  return header
    .split(",")
    .slice(0, 20)
    .map((entry, index) => {
      const [tag = "", ...params] = entry.split(";");
      // Sem `q` o peso é 1; um `q` que não é número (`q=abc`, `q=`) zera o peso e descarta a entrada.
      const q = params.find((p) => /^\s*q\s*=/i.test(p));
      const weight = q === undefined ? 1 : Number(q.slice(q.indexOf("=") + 1));
      return { tag: tag.trim(), weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter((item) => item.tag !== "" && item.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index)
    .map((item) => item.tag);
}

/**
 * Língua da requisição: cookie `sereno_locale`, depois `Accept-Language`, senão `pt-BR`.
 * Só considera as línguas em `available`. Recebe só o que precisa de `headers()`, para não
 * depender do Next.
 */
export function getLocale(
  headers: { get(name: string): string | null },
  available: readonly Locale[] = AVAILABLE_LOCALES,
): Locale {
  const pick = (tag: string) => {
    const locale = matchLocale(tag);
    return locale !== null && available.includes(locale) ? locale : null;
  };

  const fromCookie = cookieValue(headers.get("cookie") ?? "", LOCALE_COOKIE);
  const chosen = fromCookie === null ? null : pick(fromCookie);
  if (chosen) return chosen;

  for (const tag of acceptedLanguages(headers.get("accept-language") ?? "")) {
    const match = pick(tag);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}

/**
 * `{nome}` vira o valor de `vars.nome`. Variável ausente deixa o `{nome}` à vista (erro visível, não
 * quebra a tela). Uma passada só: um valor que contenha `{n}` (um nome digitado por alguém) não é
 * reinterpolado, e `$&` no valor não é padrão de substituição.
 */
export function interpolate(text: string, vars?: TranslateVars): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : placeholder,
  );
}

export function createT(locale: Locale): TFunction {
  const dictionary = dictionaries[locale];
  return Object.assign(
    (key: MessageKey, vars?: TranslateVars) => interpolate(dictionary[key], vars),
    {
      locale,
    },
  );
}

/**
 * O dicionário inteiro da língua. A página do servidor escolhe dele as chaves de que um componente
 * cliente precisa e as repassa (uma função `t` não atravessa a fronteira servidor → cliente).
 */
export function getDictionary(locale: Locale): Dictionary {
  return dictionaries[locale];
}
