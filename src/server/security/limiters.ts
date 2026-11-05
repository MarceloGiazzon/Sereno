import { rateLimited } from "../http/errors";
import { clientIp } from "../http/ip";
import { createRateLimiter, type RateLimiter } from "./rate-limit";

// Os limites por IP das rotas do criador (05-api.md, "Limites por IP"). Em memória: com várias
// réplicas, o limite é por réplica.

const HOUR_MS = 60 * 60 * 1000;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;

function build() {
  return {
    /** Criar rascunho: 10 por hora. Também freia quem tenta adivinhar o código de convite. */
    createPlaylist: createRateLimiter({ limit: 10, windowMs: HOUR_MS }),
    /**
     * Tudo o que sai para o YouTube ou o Spotify (pré-visualizar, adicionar faixa, trocar o link
     * de uma faixa): 60 por hora no total. É um limite só, dividido entre as rotas.
     */
    linkLookup: createRateLimiter({ limit: 60, windowMs: HOUR_MS }),
    // Conta (M9, 12 · seção 9.2). Cada rota tem o seu: o login é o que freia a força bruta por IP (a trava por
    // conta, no banco, vale entre réplicas); os que mandam e-mail não deixam um IP encher a caixa de ninguém.
    signup: createRateLimiter({ limit: 5, windowMs: HOUR_MS }),
    resend: createRateLimiter({ limit: 5, windowMs: HOUR_MS }),
    verify: createRateLimiter({ limit: 20, windowMs: HOUR_MS }),
    login: createRateLimiter({ limit: 10, windowMs: FIFTEEN_MIN_MS }),
    forgot: createRateLimiter({ limit: 5, windowMs: HOUR_MS }),
    reset: createRateLimiter({ limit: 20, windowMs: HOUR_MS }),
    /** Abrir um convite (`POST /api/c/:code/claim`): 30 por hora por IP (12 · 9.4). */
    claimInvite: createRateLimiter({ limit: 30, windowMs: HOUR_MS }),
    /** Trazer os convites do aparelho para a conta (cada pedido testa até 200 tokens): 20 por hora por IP. */
    attachClaims: createRateLimiter({ limit: 20, windowMs: HOUR_MS }),
    /** Trazer playlists do aparelho para a conta (cada pedido testa até 100 tokens): 20 por hora por IP. */
    attachPlaylists: createRateLimiter({ limit: 20, windowMs: HOUR_MS }),
    /** Começar um login com Google ou Facebook: 30 por hora por IP (12 · 9.2). */
    oauthStart: createRateLimiter({ limit: 30, windowMs: HOUR_MS }),
  };
}

// Numa variável global, como o cliente do banco: se cada rota ganhasse a sua cópia do módulo, o
// limite "dividido entre as rotas" viraria um limite por rota sem ninguém perceber.
const shared = globalThis as unknown as { serenoLimiters?: ReturnType<typeof build> };

export function limiters() {
  return (shared.serenoLimiters ??= build());
}

/** Conta uma ação deste IP no limitador; lança 429 com `Retry-After` se não couber. */
export function enforceLimit(limiter: RateLimiter, headers: Headers): void {
  const verdict = limiter.check(clientIp(headers));
  if (!verdict.ok) throw rateLimited(verdict.retryAfterSec);
}
