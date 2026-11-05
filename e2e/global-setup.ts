// O `next dev` compila cada rota na primeira visita, e numa máquina fria isso leva vários segundos:
// o bastante para estourar o tempo de uma asserção. Visitar as rotas antes tira essa espera dos testes.

const ROUTES = [
  "/",
  "/nova",
  "/privacidade",
  "/e/aquecimento",
  "/e/aquecimento/previa",
  "/p/aquecimento-aaaaaaaa",
  "/p/aquecimento-aaaaaaaa/encarte",
  "/p/aquecimento-aaaaaaaa/calendario.ics",
  "/p/aquecimento-aaaaaaaa/opengraph-image",
  "/api/p/aquecimento-aaaaaaaa",
  "/api/p/aquecimento-aaaaaaaa/tracks/1/note",
  // Contas (M9). Sem a forma de entrar ligada (`SERENO_FAKE_MAIL`) são 404, e o 404 também compila.
  "/entrar",
  "/criar-conta",
  "/esqueci-senha",
  "/redefinir-senha",
  "/verificar-email",
];

/**
 * As rotas que só respondem a POST: uma chamada vazia (400, ou 404 sem a forma de entrar) já as compila. Sem isto
 * a primeira chamada de um teste compila a rota, e o `next dev` recarrega a página aberta no meio do teste.
 */
const POST_ROUTES = [
  "/api/auth/signup",
  "/api/auth/resend",
  "/api/auth/verify",
  "/api/auth/login",
  "/api/auth/forgot",
  "/api/auth/reset",
  "/api/auth/logout",
];

export default async function globalSetup() {
  const base = "http://127.0.0.1:3000";
  // Em série: duas compilações juntas só disputam o mesmo processador.
  for (const route of ROUTES) {
    try {
      await fetch(base + route, { signal: AbortSignal.timeout(60_000) });
    } catch {
      // Só aquece; se falhar, o teste que precisar da rota mostra o erro de verdade.
    }
  }
  for (const route of POST_ROUTES) {
    try {
      await fetch(base + route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      // idem
    }
  }
}
