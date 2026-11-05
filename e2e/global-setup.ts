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
  "/conta",
  "/api/me",
  "/api/me/playlists",
  "/c/aquecimento",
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
  "/api/me/password",
  "/api/me/email",
  "/api/me/logout-all",
  "/api/me/playlists/attach",
  "/api/edit/aquecimento/attach",
  "/api/edit/aquecimento/unpublish",
  "/api/edit/aquecimento/publish",
  "/api/edit/aquecimento/invites",
  "/api/c/aquecimento/claim",
];

/** Rotas de DELETE (idem): sem sessão respondem 401, e é o bastante para compilar. */
const DELETE_ROUTES = ["/api/me", "/api/me/identities/google"];

/** As rotas de GET que respondem com redirecionamento: seguir o redirecionamento compilaria o que já está aquecido. */
const REDIRECT_ROUTES = [
  "/api/auth/google/start",
  "/api/auth/facebook/start",
  "/api/auth/google/callback?error=aquecimento",
  "/api/auth/fake/authorize?provider=google&state=aquecimento",
  "/api/auth/fake/approve?provider=google&state=aquecimento&sub=aquecimento",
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
  for (const route of REDIRECT_ROUTES) {
    try {
      await fetch(base + route, { redirect: "manual", signal: AbortSignal.timeout(60_000) });
    } catch {
      // idem
    }
  }
  for (const route of DELETE_ROUTES) {
    try {
      await fetch(base + route, { method: "DELETE", signal: AbortSignal.timeout(60_000) });
    } catch {
      // idem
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
