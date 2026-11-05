import { releaseAt } from "../../core/calendar";
import { db } from "../db/client";
import { env } from "../env";
import type { ReplyInput } from "../http/schemas";
import * as repliesRepo from "../repos/replies";
import * as tracksRepo from "../repos/tracks";
import { calendarConfigOf } from "../views/listener";
import { ANONYMOUS, type ListenerWho } from "./access";
import { findListener, loadPlaylist, type Forbidden } from "./listener";

// Responder ao bilhete (T78). O serviço não conhece HTTP: devolve resultados tipados e a rota traduz
// (not-found → 404, gone → 410). Quem cria lê as respostas pelo link de edição (services/editor.ts).

export type CreateReplyResult =
  { kind: "not-found" } | { kind: "gone" } | Forbidden | { kind: "created" };

/** As respostas estão abertas nesta playlist? A chave de quem cria e o bloqueio do operador. */
export const repliesOpen = (repliesEnabled: boolean): boolean =>
  repliesEnabled && !env().REPLIES_DISABLED;

/**
 * Guarda a resposta de quem ouve a uma faixa **já liberada para essa pessoa**: o servidor decide pela
 * hora dele e, no modo presente, pelo início do ouvinte do cookie. Faixa fechada, em revelação ou que
 * não existe, respostas desligadas ou bloqueadas na instância e modo presente sem início dão o mesmo
 * 404: a resposta não confirma que a faixa existe. A playlist removida é 410, como o resto da API do
 * ouvinte. Não guarda nada de quem escreveu.
 */
export async function createReply(
  slug: string,
  position: number,
  input: ReplyInput,
  now: Date,
  listenerToken?: string | null,
  who: ListenerWho = ANONYMOUS,
): Promise<CreateReplyResult> {
  const loaded = await loadPlaylist(slug, who);
  if (!("playlist" in loaded)) return loaded;
  const { playlist, invite } = loaded;
  if (!repliesOpen(playlist.repliesEnabled)) return { kind: "not-found" };

  let startedAt: Date | undefined;
  if (playlist.calendarMode === "per_listener") {
    const listener = await findListener(playlist, listenerToken, invite);
    if (!listener) return { kind: "not-found" };
    startedAt = listener.startedAt;
  }

  const tracks = await tracksRepo.listByPlaylist(db, playlist.id);
  const track = tracks.find((candidate) => candidate.position === position);
  if (!track) return { kind: "not-found" };
  const release = releaseAt(calendarConfigOf(playlist), position, startedAt);
  if (now.getTime() < release.getTime()) return { kind: "not-found" };

  await repliesRepo.insert(db, track.id, input.body.trim());
  return { kind: "created" };
}
