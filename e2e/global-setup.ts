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
}
