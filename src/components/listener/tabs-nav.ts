interface Modifiers {
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

/**
 * Para onde o foco vai numa lista de abas (padrão WAI-ARIA): setas andam de uma em uma e dão a
 * volta, Home e End vão às pontas. Devolve `null` para qualquer outra tecla e para qualquer
 * combinação com Alt, Ctrl, Cmd ou Shift: Alt+← é "voltar" e Ctrl+Home é do navegador.
 */
export function nextTabIndex(
  key: string,
  current: number,
  count: number,
  modifiers: Modifiers = {},
): number | null {
  if (count <= 0) return null;
  if (modifiers.altKey || modifiers.ctrlKey || modifiers.metaKey || modifiers.shiftKey) return null;
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
