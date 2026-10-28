import type { TFunction } from "@/i18n";

const HOUR_MS = 3_600_000;
const MAX_CLOCK_HOURS = 99;

const two = (n: number) => String(n).padStart(2, "0");

/**
 * `hh:mm:ss` até 99 h; acima disso, "N dias" (arredondado para cima: nunca promete menos).
 * Tempo zero ou negativo vira `00:00:00`. É o que o servidor imprime e o `Countdown` cliente repete.
 */
export function formatCountdown(ms: number, t: TFunction): string {
  const left = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(left / 3600);
  if (hours > MAX_CLOCK_HOURS) return t("listener.days", { n: Math.ceil(ms / (24 * HOUR_MS)) });
  return `${two(hours)}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
}
