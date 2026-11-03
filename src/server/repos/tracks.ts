import { and, asc, count, eq, gt, inArray, ne, sql } from "drizzle-orm";
import { playlists, tracks, type Playlist, type Track } from "../db/schema";
import type { Executor } from "./executor";

export type NewTrack = Omit<
  typeof tracks.$inferInsert,
  "id" | "playlistId" | "position" | "createdAt" | "updatedAt"
>;
export type TrackPatch = Partial<NewTrack>;

/**
 * Deslocamento da primeira fase de `reorder` e `renumber`. Passa de qualquer posição real
 * (o limite é de 60 faixas), então ninguém colide com o índice único enquanto as posições
 * finais não são gravadas.
 */
const PARKING_OFFSET = 1000;

export async function listByPlaylist(db: Executor, playlistId: string): Promise<Track[]> {
  return db
    .select()
    .from(tracks)
    .where(eq(tracks.playlistId, playlistId))
    .orderBy(asc(tracks.position));
}

export async function findById(db: Executor, id: string): Promise<Track | undefined> {
  const [row] = await db.select().from(tracks).where(eq(tracks.id, id)).limit(1);
  return row;
}

/** Só devolve a faixa se ela for desta playlist. */
export async function findInPlaylist(
  db: Executor,
  playlistId: string,
  id: string,
): Promise<Track | undefined> {
  const [row] = await db
    .select()
    .from(tracks)
    .where(and(eq(tracks.playlistId, playlistId), eq(tracks.id, id)))
    .limit(1);
  return row;
}

export async function findByPosition(
  db: Executor,
  playlistId: string,
  position: number,
): Promise<Track | undefined> {
  const [row] = await db
    .select()
    .from(tracks)
    .where(and(eq(tracks.playlistId, playlistId), eq(tracks.position, position)))
    .limit(1);
  return row;
}

export async function countByPlaylist(db: Executor, playlistId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(tracks)
    .where(eq(tracks.playlistId, playlistId));
  return row?.n ?? 0;
}

/**
 * Insere na última posição + 1, calculada no próprio INSERT. Duas inserções simultâneas
 * podem calcular o mesmo número: uma delas falha no índice único, e o serviço decide o que fazer.
 */
export async function insertAtEnd(
  db: Executor,
  playlistId: string,
  values: NewTrack,
): Promise<Track> {
  const [row] = await db
    .insert(tracks)
    .values({
      ...values,
      playlistId,
      position: sql`(select coalesce(max(position), 0) + 1 from tracks where playlist_id = ${playlistId})`,
    })
    .returning();
  return row!;
}

/** Atualiza `updatedAt` sozinho. Devolve `undefined` se a faixa não existe. */
export async function update(
  db: Executor,
  id: string,
  patch: TrackPatch,
): Promise<Track | undefined> {
  const [row] = await db
    .update(tracks)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(tracks.id, id))
    .returning();
  return row;
}

/** Não renumera: quem apaga uma faixa chama `renumber` em seguida, na mesma transação. */
export async function remove(db: Executor, id: string): Promise<boolean> {
  const rows = await db.delete(tracks).where(eq(tracks.id, id)).returning({ id: tracks.id });
  return rows.length > 0;
}

/**
 * Deixa as posições contíguas, de 1 a N, na ordem atual. Em duas fases: um único
 * `position = position - 1` colide com o índice único conforme a ordem em que o Postgres
 * lê as linhas.
 */
export async function renumber(db: Executor, playlistId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(tracks)
      .set({ position: sql`${tracks.position} + ${PARKING_OFFSET}` })
      .where(eq(tracks.playlistId, playlistId));
    await tx.execute(sql`
      update tracks set position = ranked.rn
      from (
        select id, (row_number() over (order by position))::int as rn
        from tracks where playlist_id = ${playlistId}
      ) as ranked
      where tracks.id = ranked.id
    `);
  });
}

/**
 * Grava `orderedIds[i]` na posição `i + 1`, em duas fases (ver `PARKING_OFFSET`).
 * A lista precisa cobrir todas as faixas da playlist, sem repetir: se sobrar alguma de fora,
 * lança um erro e a transação desfaz tudo. Quem valida e explica o erro ao usuário é o serviço.
 */
export async function reorder(
  db: Executor,
  playlistId: string,
  orderedIds: string[],
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(tracks)
      .set({ position: sql`${tracks.position} + ${PARKING_OFFSET}` })
      .where(eq(tracks.playlistId, playlistId));
    for (const [i, id] of orderedIds.entries()) {
      await tx
        .update(tracks)
        .set({ position: i + 1, updatedAt: new Date() })
        .where(and(eq(tracks.id, id), eq(tracks.playlistId, playlistId)));
    }
    const [left] = await tx
      .select({ n: count() })
      .from(tracks)
      .where(and(eq(tracks.playlistId, playlistId), gt(tracks.position, PARKING_OFFSET)));
    if ((left?.n ?? 0) > 0) {
      throw new Error("reorder: a lista de IDs não cobre todas as faixas da playlist");
    }
  });
}

/**
 * Faixas de playlists não removidas, a de checagem mais antiga primeiro (as nunca checadas na
 * frente). Quem filtra as já liberadas é o chamador, que sabe o calendário.
 */
export async function listForLinkCheck(
  db: Executor,
  limit: number,
  offset: number,
): Promise<{ track: Track; playlist: Playlist }[]> {
  return db
    .select({ track: tracks, playlist: playlists })
    .from(tracks)
    .innerJoin(playlists, eq(playlists.id, tracks.playlistId))
    .where(ne(playlists.status, "removed"))
    .orderBy(sql`${tracks.linkCheckedAt} asc nulls first`, asc(tracks.id))
    .limit(limit)
    .offset(offset);
}

/**
 * Carimba a data da checagem em faixas que **foram puladas** (já liberadas), sem mexer no `link_status`
 * nem em `updatedAt`. Sem o carimbo elas ficariam para sempre na frente da fila (`nulls first`, depois a
 * data mais antiga) e, com milhares delas, cada rodada gastaria a varredura toda sem checar nenhuma (M8, T107).
 */
export async function markLinkCheckSkipped(
  db: Executor,
  ids: readonly string[],
  at: Date,
): Promise<void> {
  if (ids.length === 0) return;
  await db
    .update(tracks)
    .set({ linkCheckedAt: at })
    .where(inArray(tracks.id, [...ids]));
}

/**
 * Grava o resultado de uma checagem de links, **só se os links da faixa ainda são os que foram
 * checados**: se o criador trocou o link no meio, o resultado vale para o link antigo e é descartado.
 * `status` ausente só atualiza a data. Não mexe em `updatedAt`: não é uma edição.
 */
export async function recordLinkCheck(
  db: Executor,
  track: Pick<Track, "id" | "youtubeId" | "spotifyId">,
  status: Track["linkStatus"] | undefined,
  at: Date,
): Promise<boolean> {
  const same = (column: typeof tracks.youtubeId | typeof tracks.spotifyId, id: string | null) =>
    id === null ? sql`${column} is null` : eq(column, id);
  const rows = await db
    .update(tracks)
    .set({ linkCheckedAt: at, ...(status ? { linkStatus: status } : {}) })
    .where(
      and(
        eq(tracks.id, track.id),
        same(tracks.youtubeId, track.youtubeId),
        same(tracks.spotifyId, track.spotifyId),
      ),
    )
    .returning({ id: tracks.id });
  return rows.length > 0;
}
