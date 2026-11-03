// A parte leve da transposição: os limites e a conta do botão. Fica fora de `chords.ts` para a tela
// poder importá-la sem trazer o `chordsheetjs` junto.

/** O intervalo da transposição, em semitons. */
export const MIN_SEMITONES = -6;
export const MAX_SEMITONES = 6;

/** Limita a transposição ao que os botões oferecem; o que não é número vale 0. */
export const clampSemitones = (n: number): number =>
  Math.min(MAX_SEMITONES, Math.max(MIN_SEMITONES, Math.trunc(n) || 0));

/** "+2", "−3" (sinal de menos de verdade, para não sumir ao lado do número) e "0". */
export const signedSemitones = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/**
 * O texto do deslocamento: "+1 semitom" no singular (de +1 ou de −1), "+2 semitons" no plural, e `original`
 * sem deslocamento. `shifted` e `shiftedOne` levam `{n}` no lugar do número com sinal.
 */
export function shiftLabel(
  shift: number,
  labels: { original: string; shifted: string; shiftedOne: string },
): string {
  if (shift === 0) return labels.original;
  return (Math.abs(shift) === 1 ? labels.shiftedOne : labels.shifted).replace(
    "{n}",
    signedSemitones(shift),
  );
}
