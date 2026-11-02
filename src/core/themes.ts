// Temas da playlist (T79). Quem cria escolhe um; a página do ouvinte o aplica com `data-palette`.
// Cada id tem um bloco em `src/styles/themes.css` (um teste confere) e um nome em `theme.<id>`
// nos dicionários. O id é o que o banco guarda: não renomeie sem migration.

/** Os temas, na ordem em que o editor os mostra. O primeiro é o padrão. */
export const THEMES = [
  "sereno",
  "claro",
  "escuro",
  "eco",
  "fazenda",
  "deserto",
  "synthwave",
  "retro",
  "nerd",
  "halloween",
  "brasil",
  "mexico",
  "argentina",
  "eua",
] as const;

export type Theme = (typeof THEMES)[number];

/** O tema de quem não escolheu nenhum: as cores de sempre, claro ou escuro como o sistema. */
export const DEFAULT_THEME: Theme = "sereno";

/**
 * Temas que fixam o esquema de cor em vez de seguir o sistema. A escolha explícita de quem ouve
 * (o botão de tema, `data-theme` no `<html>`) continua valendo por cima deles.
 */
export const THEME_SCHEME: Partial<Record<Theme, "light" | "dark">> = {
  claro: "light",
  escuro: "dark",
};

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}
