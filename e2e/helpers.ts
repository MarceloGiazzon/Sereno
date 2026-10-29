// Apoio dos E2E: semeia e apaga playlists pelo serviço (sem passar pela interface) e controla o
// relógio do servidor com o cabeçalho `x-sereno-now`.

export const DAY = 86_400_000;

/** O cabeçalho que o servidor (com `SERENO_TEST_CLOCK=1`) lê no lugar do relógio. */
export const clockAt = (ms: number) => ({ "x-sereno-now": new Date(ms).toISOString() });

/**
 * Os módulos do servidor leem `DATABASE_URL` ao serem importados, e o Playwright não carrega o
 * `.env` (o `next dev` carrega o dele). Por isso a importação é adiada até este ponto.
 */
async function server() {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Na CI não há `.env`: as variáveis já vêm do ambiente.
  }
  const [seed, editor] = await Promise.all([
    import("../src/server/services/seed"),
    import("../src/server/services/editor"),
  ]);
  return { ...seed, ...editor };
}

export interface SeededPlaylist {
  slug: string;
  editToken: string;
}

/** Cria uma playlist a partir do JSON de `scripts/examples/` (03-modelo-de-dados.md). */
export async function seedPlaylist(file: unknown): Promise<SeededPlaylist> {
  const { seedPlaylistFromJson } = await server();
  const { slug, editToken } = await seedPlaylistFromJson(file);
  return { slug, editToken };
}

export async function removePlaylist(playlist: SeededPlaylist): Promise<void> {
  const { deletePlaylist } = await server();
  await deletePlaylist(playlist.editToken);
}
