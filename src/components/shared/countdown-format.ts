const HOUR_MS = 3_600_000;
const MAX_CLOCK_HOURS = 99;

const two = (n: number) => String(n).padStart(2, "0");

/**
 * `hh:mm:ss` até 99 h; acima disso, "N dias" (arredondado para cima: nunca promete menos).
 * Tempo zero ou negativo vira `00:00:00`. É o que o servidor imprime e o `Countdown` cliente repete.
 * `daysLabel` monta o texto dos dias: a função `t` não atravessa de servidor para cliente.
 */
export function formatCountdown(ms: number, daysLabel: (days: number) => string): string {
  // Um horário inválido não pode virar "NaN:NaN:NaN": conta como zero.
  if (!Number.isFinite(ms)) return formatCountdown(0, daysLabel);
  const left = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(left / 3600);
  if (hours > MAX_CLOCK_HOURS) return daysLabel(Math.ceil(ms / (24 * HOUR_MS)));
  return `${two(hours)}:${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
}

/**
 * Quanto esperar até o número mudar. `formatCountdown` arredonda para cima, então o segundo
 * seguinte aparece quando `ms` cruza um múltiplo de 1000. Os 10 ms a mais evitam acordar um
 * instante antes da virada (os temporizadores podem adiantar) e ter de acordar de novo.
 */
export function nextTickDelay(ms: number): number {
  if (!Number.isFinite(ms)) return 1000;
  const remainder = ((ms % 1000) + 1000) % 1000;
  return (remainder === 0 ? 1000 : remainder) + 10;
}

/**
 * Espera antes de pedir a página de novo, se o pedido feito ao zerar não a trouxe (sem rede,
 * servidor fora): 8 s, dobrando até 1 min. A página nova desmonta a contagem, e isso encerra as
 * tentativas.
 */
export function refreshRetryDelay(attempt: number): number {
  // `2 ** n` chega a Infinity com n grande, e o teto de um minuto cobre isso.
  return Math.min(60_000, 8_000 * 2 ** (Math.max(attempt, 1) - 1));
}
