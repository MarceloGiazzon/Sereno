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

/** O deslize de uma peça nunca dura menos que isto, para ainda se ver andar com dias de 1 minuto… */
export const SLIDE_MIN_MS = 400;
/** …nem mais que isto (06, "Porte do CSS"): com dias de 24 h os passos chegam com horas de folga. */
export const SLIDE_MAX_MS = 45_000;
/** Na liberação, as últimas peças assentam neste tempo… */
export const RELEASE_SLIDE_MS = 1200;
/** …e o bilhete inteiro fica à vista este tempo antes de a página passar à faixa seguinte. */
export const RELEASE_HOLD_MS = 2500;
/**
 * Quanto a contagem do cartão espera, depois de zerar, para pedir a página nova. Quem comanda a
 * passagem é o bilhete (busca com folga, assenta, segura); a contagem fica de rede de segurança.
 */
export const RELEASE_GRACE_MS = JITTER_MS + RELEASE_SLIDE_MS + RELEASE_HOLD_MS + 3000;
/** A barra viva nunca chega ao fim sozinha: 100% só com o bilhete completo vindo do servidor. */
export const METER_CAP = 0.999;

/**
 * Quanto dura o deslize até o estado que acabou de chegar: metade do tempo até o próximo passo, para
 * a peça parar antes de o passo seguinte chegar (senão os deslizes se sobrepõem e as palavras se
 * atravessam). `nextChangeAt` nulo é a liberação.
 */
export function slideDuration(nextChangeAtIso: string | null, serverNowMs: number): number {
  if (nextChangeAtIso === null) return RELEASE_SLIDE_MS;
  const gap = Date.parse(nextChangeAtIso) - serverNowMs;
  if (!Number.isFinite(gap)) return SLIDE_MAX_MS;
  return Math.min(SLIDE_MAX_MS, Math.max(SLIDE_MIN_MS, gap / 2));
}

/**
 * Onde a barra de progresso deve estar agora. O progresso cresce em linha reta com o tempo
 * (`revealProgress`), então do último valor do servidor (`progress`, recebido em `anchorMs`) até a
 * liberação basta interpolar. É a mesma informação da contagem regressiva: não decide nada.
 */
export function meterValue(
  progress: number,
  anchorMs: number,
  releaseAtMs: number,
  nowMs: number,
): number {
  const span = releaseAtMs - anchorMs;
  const walked = span > 0 ? Math.min(1, Math.max(0, nowMs - anchorMs) / span) : 1;
  return Math.min(METER_CAP, Math.max(progress, progress + (1 - progress) * walked));
}

/** De quanto em quanto tempo a barra viva anda: uns 400 passos até a liberação, de 250 ms a 30 s. */
export function meterTick(anchorMs: number, releaseAtMs: number): number {
  return Math.min(30_000, Math.max(250, (releaseAtMs - anchorMs) / 400));
}

/**
 * Número em [0, 1) para a folga acima. Só espalha pedidos, mas sai de `crypto` como todo
 * aleatório do projeto: assim o checklist de 07 (T55) pode proibir o aleatório fraco em todo o código.
 */
export function unitRandom(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;
}
