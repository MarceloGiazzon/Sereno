/** Menor espera entre duas buscas: não martela o servidor se o relógio do aparelho estiver adiantado. */
export const MIN_WAIT_MS = 1000;
/** `setTimeout` guarda o atraso em 32 bits com sinal (~24,8 dias); fica abaixo disso. */
export const MAX_WAIT_MS = 2_000_000_000;
/** Folga aleatória que espalha os pedidos de quem abriu a página na mesma hora. */
export const JITTER_MS = 3000;
export const RETRY_BASE_MS = 5000;
export const RETRY_MAX_MS = 60_000;

/**
 * Quanto esperar para buscar o estado que passa a valer em `nextChangeAt`.
 * `serverNowMs` é a hora do servidor estimada neste instante (a do aparelho mais a diferença
 * medida na página) e `random` vem de `unitRandom()`, em [0, 1): só espalha pedidos, não é segurança.
 */
export function waitUntil(nextChangeAtIso: string, serverNowMs: number, random: number): number {
  const due = Date.parse(nextChangeAtIso) - serverNowMs;
  if (!Number.isFinite(due)) return RETRY_BASE_MS;
  return Math.min(MAX_WAIT_MS, Math.max(MIN_WAIT_MS, due + random * JITTER_MS));
}

/** Espera depois da `failures`-ésima falha seguida (1, 2, …): dobra a cada vez, até um minuto. */
export function retryWait(failures: number, random: number): number {
  // `2 ** n` chega a Infinity com n grande, e o teto de um minuto cobre isso.
  return (
    Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** (Math.max(failures, 1) - 1)) + random * JITTER_MS
  );
}

/**
 * Número em [0, 1) para a folga acima. Só espalha pedidos, mas sai de `crypto` como todo
 * aleatório do projeto: assim o checklist de 07 (T55) pode proibir o aleatório fraco em todo o código.
 */
export function unitRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}
