import type { CSSProperties } from "react";

/** Variáveis CSS em `style` (`--cover-a`, `--value`…): o React as aceita, mas `CSSProperties` não as tipa. */
export const cssVars = (vars: Record<`--${string}`, string>): CSSProperties =>
  vars as CSSProperties;

/** O `--stack-gap` do protótipo, em passos da escala de espaço (`--space-N`). */
export const stackGap = (space: number): CSSProperties =>
  cssVars({ "--stack-gap": `var(--space-${space})` });
