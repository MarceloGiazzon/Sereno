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
  const [seed, editor, key] = await Promise.all([
    import("../src/server/services/seed"),
    import("../src/server/services/editor"),
    import("../src/server/http/editor-key"),
  ]);
  return { ...seed, ...editor, tokenKey: key.tokenKey };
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
  const { deletePlaylist, tokenKey } = await server();
  await deletePlaylist(tokenKey(playlist.editToken));
}

/**
 * Passa a playlist a "só para convidados" e resgata, direto no banco, um convite para um aparelho: devolve o token do
 * cookie `sereno_i_<slug>` desse aparelho. O resgate de verdade (a página `/c/<código>`) vem na T128.
 */
export async function inviteOnlyWithGuest(playlist: SeededPlaylist): Promise<string> {
  await server();
  const [{ db }, { invites, playlists }, { eq }, { hashToken, newToken }] = await Promise.all([
    import("../src/server/db/client"),
    import("../src/server/db/schema"),
    import("drizzle-orm"),
    import("../src/server/security/tokens"),
  ]);
  const [row] = await db
    .update(playlists)
    .set({ audience: "invite" })
    .where(eq(playlists.slug, playlist.slug))
    .returning({ id: playlists.id });
  if (!row) throw new Error(`sem playlist ${playlist.slug}`);
  const claimToken = newToken();
  await db.insert(invites).values({
    playlistId: row.id,
    code: newToken(),
    status: "claimed",
    claimedAt: new Date(),
    claimTokenHash: hashToken(claimToken),
  });
  return claimToken;
}

export interface SeedTrack {
  /** Os 11 caracteres do vídeo do YouTube. */
  id: string;
  title: string;
  artist: string;
  note: string;
}

/**
 * Uma playlist de calendário fixo em UTC: a faixa N chega às 08:00 do dia `2026-12-0N`, com um dia
 * de intervalo. Com ela os relógios dos testes ficam fáceis de ler: `Date.UTC(2026, 11, 2, 12)` é
 * "a faixa 2 já chegou e a 3 chega daqui a 20 h".
 */
export function fixedPlaylist(title: string, tracks: SeedTrack[]) {
  return {
    title,
    creatorName: "Ana",
    timezone: "UTC",
    releaseTime: "08:00",
    startDate: "2026-12-01",
    calendarMode: "fixed",
    dayLengthSeconds: 86_400,
    publish: true,
    tracks: tracks.map(({ id, ...track }) => ({
      url: `https://www.youtube.com/watch?v=${id}`,
      ...track,
    })),
  };
}

/** O instante (UTC) do dia `day` de dezembro de 2026, nas horas dadas. */
export const dec = (day: number, hour = 0, minute = 0) => Date.UTC(2026, 11, day, hour, minute);

/** Faz desta conta a dona da playlist (o que criar logado faz na T124): para os testes de apagar a conta. */
export async function giveToAccount(slug: string, email: string): Promise<void> {
  await server();
  const [{ db }, { playlists, users }, { eq }] = await Promise.all([
    import("../src/server/db/client"),
    import("../src/server/db/schema"),
    import("drizzle-orm"),
  ]);
  const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!owner) throw new Error(`sem conta para ${email}`);
  await db.update(playlists).set({ ownerUserId: owner.id }).where(eq(playlists.slug, slug));
}

/** `true` se a playlist ainda existe no banco (pelo slug). */
export async function playlistExists(slug: string): Promise<boolean> {
  await server();
  const [{ db }, { playlists }, { eq }] = await Promise.all([
    import("../src/server/db/client"),
    import("../src/server/db/schema"),
    import("drizzle-orm"),
  ]);
  const rows = await db
    .select({ id: playlists.id })
    .from(playlists)
    .where(eq(playlists.slug, slug));
  return rows.length > 0;
}

/**
 * Apaga a conta que tem esta identidade do Google ou do Facebook (uma conta criada pelo Facebook, ou pelo Google
 * sem e-mail verificado, não tem e-mail para achá-la).
 */
export async function removeAccountBySub(sub: string): Promise<void> {
  await server();
  const [{ db }, { authIdentities, users }, { eq, inArray }] = await Promise.all([
    import("../src/server/db/client"),
    import("../src/server/db/schema"),
    import("drizzle-orm"),
  ]);
  const owners = await db
    .select({ id: authIdentities.userId })
    .from(authIdentities)
    .where(eq(authIdentities.providerUserId, sub));
  if (owners.length > 0) {
    await db.delete(users).where(
      inArray(
        users.id,
        owners.map((owner) => owner.id),
      ),
    );
  }
}

/**
 * Apaga uma conta de teste pelo e-mail (as sessões, os tokens de e-mail e as identidades saem junto, em
 * cascata). Os testes de conta usam e-mails únicos, mas o banco é o mesmo do desenvolvimento.
 */
export async function removeAccount(email: string): Promise<void> {
  await server(); // carrega o `.env` antes de o cliente do banco ser importado
  const [{ db }, { users }, { eq }] = await Promise.all([
    import("../src/server/db/client"),
    import("../src/server/db/schema"),
    import("drizzle-orm"),
  ]);
  await db.delete(users).where(eq(users.email, email));
}
