export interface RateLimiterOptions {
  /** Quantas ações cabem na janela. */
  limit: number;
  windowMs: number;
  /** Relógio injetável, para os testes. */
  now?: () => number;
  /** Teto de chaves guardadas: protege a memória de quem inventa um IP por requisição. */
  maxKeys?: number;
}

export interface RateLimitResult {
  ok: boolean;
  /** Segundos até a próxima ação caber. 0 quando `ok`. */
  retryAfterSec: number;
}

/** De tempos em tempos, descarta as chaves que já saíram da janela. */
const SWEEP_EVERY_MS = 10 * 60 * 1000;

/**
 * Janela deslizante em memória, por processo (com várias réplicas, o limite é por réplica).
 * Só as ações aceitas são anotadas: quem insiste depois de bloqueado não prolonga o bloqueio.
 */
export function createRateLimiter({
  limit,
  windowMs,
  now = () => Date.now(),
  maxKeys = 10_000,
}: RateLimiterOptions) {
  const hits = new Map<string, number[]>();
  let lastSweep = now();

  function sweep(at: number) {
    lastSweep = at;
    for (const [key, times] of hits) {
      const recent = times.filter((t) => t > at - windowMs);
      if (recent.length === 0) hits.delete(key);
      else if (recent.length !== times.length) hits.set(key, recent);
    }
  }

  /** Guarda e leva a chave para o fim do Map: a primeira é sempre a menos usada. */
  function touch(key: string, times: number[]) {
    hits.delete(key);
    hits.set(key, times);
  }

  function check(key: string): RateLimitResult {
    const at = now();
    if (at - lastSweep >= SWEEP_EVERY_MS) sweep(at);

    const recent = (hits.get(key) ?? []).filter((t) => t > at - windowMs);
    if (recent.length >= limit) {
      touch(key, recent);
      const oldest = recent[0]!;
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - at) / 1000)) };
    }

    if (!hits.has(key) && hits.size >= maxKeys) {
      sweep(at);
      // Ainda cheio: solta a chave menos usada (a primeira do Map).
      if (hits.size >= maxKeys) hits.delete(hits.keys().next().value!);
    }
    recent.push(at);
    touch(key, recent);
    return { ok: true, retryAfterSec: 0 };
  }

  return { check, size: () => hits.size };
}

export type RateLimiter = ReturnType<typeof createRateLimiter>;
