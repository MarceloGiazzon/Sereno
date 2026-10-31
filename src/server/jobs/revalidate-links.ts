import { db } from "../db/client";
import type { Playlist, Track } from "../db/schema";
import * as listenersRepo from "../repos/listeners";
import * as tracksRepo from "../repos/tracks";
import { checkLinkAvailability, type LinkAvailability } from "../services/links";
import { lockedUpTo } from "../views/editor";

/** Quantas faixas cada execução verifica. */
export const REVALIDATE_BATCH = 100;
/** Quantas faixas no máximo a execução olha para achar as 100: as já liberadas ficam no caminho. */
const MAX_SCAN = 5000;
const PAGE = 500;
/** Consultas ao mesmo tempo: o bastante para não demorar, sem martelar o YouTube e o Spotify. */
const CONCURRENCY = 5;

export type LinkChecker = (
  platform: "youtube" | "spotify",
  id: string,
) => Promise<LinkAvailability>;

/**
 * A faixa pode ser checada? Só as que ainda não foram liberadas: depois disso o criador não pode mais
 * trocar o link, e o aviso não serviria para nada. Rascunho (nenhuma travada) entra.
 */
async function isUnreleased(
  track: Track,
  playlist: Playlist,
  now: Date,
  cache: Map<string, number>,
): Promise<boolean> {
  let locked = cache.get(playlist.id);
  if (locked === undefined) {
    const [count, starts] = await Promise.all([
      tracksRepo.countByPlaylist(db, playlist.id),
      listenersRepo.listStarts(db, playlist.id),
    ]);
    locked = lockedUpTo(playlist, count, starts, now);
    cache.set(playlist.id, locked);
  }
  return track.position > locked;
}

/**
 * O que a checagem diz de uma faixa com um ou dois links: com **qualquer** link quebrado é `broken`
 * (o criador quer saber, mesmo que o outro toque); com todos abertos, `ok`; e se algum não pôde ser
 * checado (rede, serviço fora) e nenhum quebrou, `undefined`: nada se afirma e o estado fica como estava.
 */
export function combine(results: LinkAvailability[]): "ok" | "broken" | undefined {
  if (results.includes("broken")) return "broken";
  if (results.length > 0 && results.every((result) => result === "ok")) return "ok";
  return undefined;
}

/**
 * Verifica até 100 faixas ainda não liberadas, a de checagem mais antiga primeiro, e marca cada uma
 * como `ok` ou `broken`. Uma faixa que não pôde ser checada ganha só a data (não fica na frente da fila
 * para sempre). Devolve quantas foram verificadas.
 */
export async function revalidateLinks(
  now: Date,
  check: LinkChecker = checkLinkAvailability,
): Promise<{ checked: number }> {
  const cache = new Map<string, number>();
  const due: Track[] = [];
  for (let offset = 0; offset < MAX_SCAN && due.length < REVALIDATE_BATCH; offset += PAGE) {
    const rows = await tracksRepo.listForLinkCheck(db, PAGE, offset);
    for (const { track, playlist } of rows) {
      if (due.length >= REVALIDATE_BATCH) break;
      if (await isUnreleased(track, playlist, now, cache)) due.push(track);
    }
    if (rows.length < PAGE) break;
  }

  const verify = async (track: Track) => {
    const results = await Promise.all([
      ...(track.youtubeId ? [check("youtube", track.youtubeId)] : []),
      ...(track.spotifyId ? [check("spotify", track.spotifyId)] : []),
    ]);
    await tracksRepo.recordLinkCheck(db, track, combine(results), now);
  };

  for (let i = 0; i < due.length; i += CONCURRENCY) {
    // Um erro inesperado numa faixa (o banco, por exemplo) não impede a checagem das outras.
    const settled = await Promise.allSettled(due.slice(i, i + CONCURRENCY).map(verify));
    for (const outcome of settled) {
      if (outcome.status === "rejected")
        console.error("Falha ao checar uma faixa.", outcome.reason);
    }
  }
  return { checked: due.length };
}
