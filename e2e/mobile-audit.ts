// A guarda do celular (T93): as funções que rodam DENTRO da página e a lista de exceções.
// `audit` não pode usar nada de fora dela: o Playwright a serializa e a executa no navegador.

export const WIDTH = 390;
/** O piso da guarda; o desenho é 48 px (`--tap-min`). Tolerância de 0,5 px. */
export const MIN_TARGET = 44;
/** O iOS dá zoom ao focar um campo abaixo disso. */
export const MIN_FIELD_FONT = 16;

export interface Failure {
  kind: "overflow" | "field" | "target";
  /** `tag.classe "texto"`. */
  element: string;
  detail: string;
}

export interface AuditResult {
  pointerCoarse: boolean;
  innerWidth: number;
  failures: Failure[];
}

/**
 * Uma exceção só vale para o que a WCAG 2.5.8 permite (link dentro de frase, alvo equivalente à
 * mão, etc.) e deve dizer o porquê. Começa vazia: o certo é consertar. Um teste final falha se
 * alguma entrada não foi usada.
 */
export const ALLOW: { state: string; target: string; reason: string }[] = [];

export function audit({
  width,
  minTarget,
  minFont,
}: {
  width: number;
  minTarget: number;
  minFont: number;
}): AuditResult {
  const failures: Failure[] = [];
  const describe = (el: Element) => {
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    const cls =
      typeof el.className === "string" && el.className
        ? "." + el.className.trim().split(/\s+/).join(".")
        : "";
    const label =
      text ||
      el.getAttribute("aria-label") ||
      el.getAttribute("title") ||
      el.getAttribute("id") ||
      "";
    return `${el.tagName.toLowerCase()}${cls} "${label}"`;
  };
  const visible = (el: Element) => {
    if (el.closest("[inert], [hidden]")) return false;
    if (el.getClientRects().length === 0) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden";
  };

  // (a) sem rolagem lateral.
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth || window.innerWidth !== width) {
    const wide = [...document.body.querySelectorAll("*")]
      .filter((el) => visible(el) && el.getBoundingClientRect().right > width + 0.5)
      .slice(0, 5);
    failures.push({
      kind: "overflow",
      element: wide.map(describe).join(" | ") || "(nenhum elemento à direita)",
      detail: `scrollWidth ${root.scrollWidth}, clientWidth ${root.clientWidth}, innerWidth ${window.innerWidth}`,
    });
  }

  // (b) todo campo visível com fonte >= 16 px.
  const noKeyboard = new Set([
    "checkbox",
    "radio",
    "range",
    "file",
    "button",
    "submit",
    "reset",
    "image",
    "color",
    "hidden",
  ]);
  for (const el of document.querySelectorAll("input, textarea, select, [contenteditable]")) {
    if (el instanceof HTMLInputElement && noKeyboard.has(el.type)) continue;
    if (!visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < minFont)
      failures.push({ kind: "field", element: describe(el), detail: `fonte ${size} px` });
  }

  // (c) todo alvo visível >= 44x44. Rádio, caixa e arquivo: a união com os rótulos.
  const selector =
    "a[href], button, summary, select, input, textarea, [role=button], [role=tab], [role=link], [role=radio], [role=checkbox], [role=switch]";
  for (const el of document.querySelectorAll(selector)) {
    if (el instanceof HTMLInputElement && el.type === "hidden") continue;
    const labels = el instanceof HTMLInputElement ? [...(el.labels ?? [])] : [];
    const group = [el, ...labels];
    // Visível se ele ou algum rótulo aparece (o input de um `.segmented` é transparente).
    if (!group.some(visible)) continue;
    if (el.closest("[inert], [hidden]")) continue;
    // O campo de arquivo e os rádios escondidos valem pelo rótulo; o resto, por ele mesmo.
    const rects = (
      el instanceof HTMLInputElement &&
      (el.type === "radio" || el.type === "checkbox" || el.type === "file")
        ? group
        : [el]
    )
      .filter((item) => item.getClientRects().length > 0)
      .map((item) => item.getBoundingClientRect());
    if (rects.length === 0) continue;
    const left = Math.min(...rects.map((r) => r.left));
    const right = Math.max(...rects.map((r) => r.right));
    const top = Math.min(...rects.map((r) => r.top));
    const bottom = Math.max(...rects.map((r) => r.bottom));
    const w = right - left;
    const h = bottom - top;
    if (w >= minTarget - 0.5 && h >= minTarget - 0.5) continue;

    // Exceção automática (WCAG 2.5.8): link em linha dentro de uma frase, ou seja, com texto solto
    // (não de outro elemento) no mesmo parágrafo. Um link ao lado de um `<span>` não é frase.
    if (el instanceof HTMLAnchorElement && getComputedStyle(el).display === "inline") {
      const inSentence = [...(el.parentElement?.childNodes ?? [])].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
      );
      if (inSentence) continue;
    }
    failures.push({
      kind: "target",
      element: describe(el),
      detail: `${Math.round(w * 10) / 10}x${Math.round(h * 10) / 10} px`,
    });
  }

  return {
    pointerCoarse: matchMedia("(pointer: coarse)").matches,
    innerWidth: window.innerWidth,
    failures,
  };
}
