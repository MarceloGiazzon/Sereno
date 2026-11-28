import { ZodError, type z } from "zod";
import { MAX_PLAYLIST_TITLE } from "../../core/limits";
import { createT, type Locale, type MessageKey, type Translate } from "../../i18n";
import { env } from "../env";
import { gone, validation } from "../http/errors";
import { db } from "../db/client";
import type { EditorKey } from "../http/editor-key";
import * as listenersRepo from "../repos/listeners";
import * as notesRepo from "../repos/notes";
import * as tracksRepo from "../repos/tracks";
import { noteLockedUpTo } from "../views/editor";
import { assertInvite, assertInviteForCopy, assertMayCreate, findPlaylist } from "./editor";
import { exportPlaylist } from "./export";
import { playlistFile, type PlaylistFile } from "./playlist-file";
import { insertPlaylistFile, type InsertOptions, type StoredDraw } from "./seed";

// Importar e duplicar (T73). Os dois criam um rascunho novo a partir do arquivo de `playlist-file.ts`,
// com slug, token e sorteio do bilhete novos, e respondem como `POST /api/playlists`. Ouvintes,
// assinaturas e denúncias nunca vêm junto: o arquivo não os tem.

export interface Created {
  /** Só existe nesta resposta: no banco fica o hash. */
  editToken: string;
  editUrl: string;
}

/** Os nomes dos campos do arquivo, para dizer onde está o problema na língua de quem pediu. */
const FILE_FIELDS: Record<string, MessageKey> = {
  version: "import.field.version",
  title: "import.field.title",
  description: "import.field.description",
  creatorName: "import.field.creatorName",
  epilogue: "import.field.epilogue",
  timezone: "import.field.timezone",
  releaseTime: "import.field.releaseTime",
  startDate: "import.field.startDate",
  calendarMode: "import.field.calendarMode",
  dayLengthSeconds: "import.field.dayLengthSeconds",
  tracks: "import.field.tracks",
};

const TRACK_FIELDS: Record<string, MessageKey> = {
  url: "import.field.url",
  altUrl: "import.field.altUrl",
  title: "import.field.title",
  artist: "import.field.artist",
  note: "import.field.note",
  lyrics: "import.field.lyrics",
  translation: "import.field.translation",
  chords: "import.field.chords",
};

/** Mais que isso não ajuda quem lê; o resto aparece depois de corrigir os primeiros. */
const MAX_FIELDS = 10;

function where(path: readonly PropertyKey[], t: Translate): string {
  const [first, index, field] = path;
  if (first === "tracks" && typeof index === "number") {
    const track = t("import.track", { n: index + 1 });
    const key = typeof field === "string" ? TRACK_FIELDS[field] : undefined;
    return key ? `${track} · ${t(key)}` : track;
  }
  const key = typeof first === "string" ? FILE_FIELDS[first] : undefined;
  return t(key ?? "import.field.file");
}

/** "Faixa 3 · Link", "Fuso horário", "Faixa 2 · campo desconhecido: capa": um por lugar, sem repetir. */
export function describeIssues(issues: readonly z.core.$ZodIssue[], t: Translate): string[] {
  const fields = issues.map((issue) =>
    issue.code === "unrecognized_keys"
      ? `${where(issue.path, t)} · ${t("import.unknownField", { keys: issue.keys.join(", ") })}`
      : where(issue.path, t),
  );
  return [...new Set(fields)].slice(0, MAX_FIELDS);
}

/** Valida o arquivo como rascunho: um `publish: true` que venha nele não vale aqui. */
function parseFile(input: unknown, t: Translate): PlaylistFile {
  const raw =
    typeof input === "object" && input !== null && !Array.isArray(input)
      ? { ...input, publish: false }
      : input;
  try {
    return playlistFile.parse(raw);
  } catch (err) {
    if (err instanceof ZodError) {
      throw validation("error.importInvalid", { fields: describeIssues(err.issues, t) });
    }
    throw err;
  }
}

async function create(file: PlaylistFile, now: Date, options?: InsertOptions): Promise<Created> {
  const { editToken } = await insertPlaylistFile(file, now, options);
  return { editToken, editUrl: `${env().publicUrl}/e/${editToken}` };
}

/**
 * `POST /api/playlists/import`. O convite vale como em `createPlaylist`; com a sessão aberta a playlist nasce da conta,
 * e com `CREATE_REQUIRES_ACCOUNT=1` só se importa logado.
 */
export async function importPlaylist(
  input: { inviteCode?: string; file?: unknown },
  locale: Locale,
  now: Date,
  ownerUserId: string | null = null,
): Promise<Created> {
  assertMayCreate(ownerUserId);
  await assertInvite(input.inviteCode);
  return create(parseFile(input.file, createT(locale)), now, { ownerUserId });
}

/** "Dezembro" vira "Dezembro (cópia)", cortando o título para caber nos 80 caracteres. */
export function copyTitle(title: string, t: Translate): string {
  if (title === "") return "";
  const suffix = ` ${t("import.copySuffix")}`;
  // O limite conta unidades UTF-16, como o `max` do esquema; um emoji cortado ao meio sai inteiro.
  let base = title.slice(0, MAX_PLAYLIST_TITLE - suffix.length);
  if (/[\uD800-\uDBFF]$/.test(base)) base = base.slice(0, -1);
  return `${base.trimEnd()}${suffix}`;
}

/**
 * Os sorteios dos bilhetes que alguém já viu embaralhados na original, pelo índice da faixa. A cópia
 * costuma ser divulgada ao mesmo público: um segundo sorteio do mesmo texto, comparado com o primeiro,
 * ajudaria a deduzir a ordem (D-021, T101). Os outros bilhetes sorteiam de novo, como a R-17 pede.
 */
async function seenDraws(key: EditorKey, now: Date): Promise<Map<number, StoredDraw>> {
  const playlist = await findPlaylist(db, key).catch(() => undefined);
  if (!playlist) return new Map();
  const [tracks, starts] = await Promise.all([
    tracksRepo.listByPlaylist(db, playlist.id),
    listenersRepo.listStarts(db, playlist.id),
  ]);
  const seen = noteLockedUpTo(playlist, tracks.length, starts, now);
  const notes = await notesRepo.getMany(
    db,
    tracks.filter((track) => track.position <= seen).map((track) => track.id),
  );
  const draws = new Map<number, StoredDraw>();
  for (const [index, track] of tracks.entries()) {
    const note = notes.get(track.id);
    if (note) {
      draws.set(index, {
        body: note.body,
        mode: note.mode,
        tokens: note.tokens,
        initialOrder: note.initialOrder,
        settleOrder: note.settleOrder,
        tokenIds: note.tokenIds,
        groups: note.groups,
      });
    }
  }
  return draws;
}

/**
 * `POST /api/edit/:token/duplicate`. O link de edição basta, sem convite: quem o tem já criou nesta
 * instância (R-18). A exceção são as playlists grátis: veja `assertInviteForCopy` (T144). A playlist removida pela moderação não volta como cópia. O bilhete que já foi
 * visto se revelando mantém o sorteio na cópia (T101); os demais sorteiam de novo.
 */
export async function duplicatePlaylist(
  key: EditorKey,
  locale: Locale,
  now: Date,
  inviteCode?: string,
): Promise<Created> {
  const { status, file } = await exportPlaylist(key);
  if (status === "removed") throw gone();
  // A cópia nasce da conta de quem pediu (a sessão do pedido), mesmo que o editor tenha sido aberto pelo link.
  const ownerUserId = key.userId;
  assertMayCreate(ownerUserId);
  await assertInviteForCopy(inviteCode);
  const t = createT(locale);
  const draws = await seenDraws(key, now);
  return create(parseFile({ ...file, title: copyTitle(file.title ?? "", t) }, t), now, {
    draws,
    ownerUserId,
  });
}
