import type { OpenTarget } from "@/core/links";
import type { MessageKey, TFunction } from "@/i18n";

/** Qual botão de abrir a pessoa usou por último (`OpenTarget.kind`); vale para todas as playlists. */
export const OPEN_PREF_KEY = "sereno-open-pref";
/** Marca que a dica do Brave já foi mostrada e a pessoa seguiu para a música. */
export const BRAVE_TIP_KEY = "sereno-brave-tip-seen";

export const heardKey = (slug: string): string => `sereno-heard-${slug}`;

/** Os textos que o `labelKey` de `openTargets` pode pedir; um teste confere que não falta nenhum. */
export const OPEN_LABEL_KEYS = [
  "open.youtubeApp",
  "open.ytMusicApp",
  "open.browser",
  "open.spotifyApp",
  "open.brave",
] as const satisfies readonly MessageKey[];

export interface OpenLabels {
  /** Por `labelKey` do botão. */
  buttons: Readonly<Record<string, string>>;
  more: string;
  copy: string;
  copied: string;
  copyFailed: string;
  playing: string;
  braveTip: string;
  lockScreenHint: string;
}

/** O cliente não recebe a função `t`: o servidor entrega todos os textos já prontos. */
export function buildOpenLabels(t: TFunction): OpenLabels {
  return {
    buttons: Object.fromEntries(OPEN_LABEL_KEYS.map((key) => [key, t(key)])),
    more: t("open.more"),
    copy: t("open.copy"),
    copied: t("open.copied"),
    copyFailed: t("open.copyFailed"),
    playing: t("listener.playingOutside"),
    braveTip: t("listener.braveTip"),
    lockScreenHint: t("listener.lockScreenHint"),
  };
}

/**
 * Separa os botões entre os que ficam à vista (`main`, o primeiro é o destacado) e os de
 * "Outras opções" (`more`). Sem preferência vale o `primary` de cada destino. Com preferência
 * (um `kind` que exista na lista), esse botão passa para o primeiro lugar e à vista, mesmo que
 * estivesse em "Outras opções"; os demais seguem como estavam.
 */
export function arrangeButtons(
  buttons: readonly OpenTarget[],
  preferred: string | null,
): { main: OpenTarget[]; more: OpenTarget[] } {
  const first = buttons.find((button) => button.kind === preferred);
  const rest = first ? buttons.filter((button) => button !== first) : [...buttons];
  return {
    main: [...(first ? [first] : []), ...rest.filter((button) => button.primary)],
    more: rest.filter((button) => !button.primary),
  };
}

/** `[1,3]` → posições já ouvidas. Valor ausente, quebrado ou de outro formato vira lista vazia. */
export function parseHeard(raw: string | null): number[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is number => Number.isInteger(item) && item > 0);
  } catch {
    return [];
  }
}

/** O texto a guardar depois de marcar `position` como ouvida (ordenado, sem repetir). */
export function withHeard(raw: string | null, position: number): string {
  const heard = new Set(parseHeard(raw));
  heard.add(position);
  return JSON.stringify([...heard].sort((a, b) => a - b));
}

/**
 * O que mostrar na lista para uma faixa liberada. `raw` é o que o `localStorage` tem (ou `null`
 * se ainda não se leu, como no servidor): sem leitura não se afirma nada.
 */
export function heardStatus(
  raw: string | null,
  position: number,
): "unknown" | "heard" | "not-heard" {
  if (raw === null) return "unknown";
  return parseHeard(raw).includes(position) ? "heard" : "not-heard";
}

/**
 * O que gravar no aparelho quando a pessoa toca num botão de abrir, como pares [chave, valor]:
 * a escolha (volta ao topo da próxima vez), a faixa como ouvida e, no Brave, a dica como vista
 * (ela já a viu quando clica).
 */
export function openedWrites(opened: {
  kind: string;
  slug: string;
  position: number;
  /** O que o aparelho tem hoje em `heardKey(slug)`. */
  heardRaw: string | null;
  inBrave: boolean;
}): [key: string, value: string][] {
  const writes: [string, string][] = [
    [OPEN_PREF_KEY, opened.kind],
    [heardKey(opened.slug), withHeard(opened.heardRaw, opened.position)],
  ];
  if (opened.inBrave) writes.push([BRAVE_TIP_KEY, "1"]);
  return writes;
}
