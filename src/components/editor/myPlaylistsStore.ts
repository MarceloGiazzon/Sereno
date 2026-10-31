import { MAX_PLAYLIST_TITLE } from "@/core/limits";
import { readStored, writeStored } from "../shared/browser";

/** A lista "Minhas playlists", neste aparelho: `[{ title, slug, editUrl, published, updatedAt }]`. */
export const MINE_KEY = "sereno-mine";

/** Mais que isto ninguém tem; limita o que a tela desenha mesmo que o armazenamento tenha sido adulterado. */
export const MAX_MINE = 100;

export type MineEntry = {
  /** Vazio enquanto o rascunho não tem título. */
  title: string;
  /** Vazio logo depois de criar: o slug só chega com a primeira leitura do editor. */
  slug: string;
  /** O caminho de edição (`/e/<token>`), sempre deste site: é o único jeito de voltar à playlist. */
  editUrl: string;
  /** Só playlist publicada tem página pública; a de rascunho dá 404. */
  published: boolean;
  /** Data ISO da última alteração. */
  updatedAt: string;
};

/** O token de edição: 24 caracteres base62, como `newToken()` em `server/security/tokens.ts`. */
export const EDIT_TOKEN_SHAPE = /^[0-9A-Za-z]{24}$/;
const EDIT_PATH = /^\/e\/[0-9A-Za-z]{24}$/;
// Mesmo formato de `isSlug`, em `server/http/respond.ts` (um componente cliente não importa do servidor).
const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const EPOCH = new Date(0).toISOString();

export const editPath = (token: string) => `/e/${token}`;

/**
 * O que está no `localStorage` pode ter sido editado à mão ou vir de outra versão do app, e vira
 * `href` na tela: só passa um caminho `/e/<token>` (um endereço completo perde o domínio).
 */
function normalizeEditUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let path = value;
  if (!value.startsWith("/")) {
    try {
      path = new URL(value).pathname;
    } catch {
      return null;
    }
  }
  return EDIT_PATH.test(path) ? path : null;
}

function toEntry(item: unknown): MineEntry | null {
  if (typeof item !== "object" || item === null) return null;
  const raw = item as Record<string, unknown>;
  const editUrl = normalizeEditUrl(raw.editUrl);
  if (!editUrl) return null; // sem o link de edição não há o que listar
  const slug = typeof raw.slug === "string" && SLUG_SHAPE.test(raw.slug) ? raw.slug : "";
  const updatedAt =
    typeof raw.updatedAt === "string" && Number.isFinite(Date.parse(raw.updatedAt))
      ? raw.updatedAt
      : EPOCH;
  return {
    title: typeof raw.title === "string" ? raw.title.trim().slice(0, MAX_PLAYLIST_TITLE) : "",
    slug,
    editUrl,
    published: raw.published === true && slug !== "",
    updatedAt,
  };
}

/** Lê o valor bruto do `localStorage`. Nunca lança: lixo, JSON quebrado e `null` dão lista vazia. */
export function parseMine(raw: string | null): MineEntry[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const entries: MineEntry[] = [];
  for (const item of data.slice(0, MAX_MINE)) {
    const entry = toEntry(item);
    if (!entry || seen.has(entry.editUrl)) continue;
    seen.add(entry.editUrl);
    entries.push(entry);
  }
  // A mais recente primeiro; empate fica na ordem em que foi gravado.
  return entries.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}

/** A lista com `entry` no lugar de quem tem o mesmo link de edição (ou no início, se for nova). */
export function upsertMine(raw: string | null, entry: MineEntry): MineEntry[] {
  const clean = toEntry(entry);
  const current = parseMine(raw);
  if (!clean) return current;
  return [clean, ...current.filter((e) => e.editUrl !== clean.editUrl)].slice(0, MAX_MINE);
}

/** Grava (ou atualiza) uma playlist na lista deste aparelho. Sem armazenamento, não faz nada. */
export function rememberPlaylist(entry: MineEntry): void {
  writeStored(MINE_KEY, JSON.stringify(upsertMine(readStored(MINE_KEY), entry)));
}

/**
 * A lista sem a playlist de `editUrl` (apagada); o resto fica como está. Aceita o caminho (`/e/<token>`)
 * ou o endereço completo, que é o que a tela do editor tem: a lista guarda só o caminho.
 */
export function removeMine(raw: string | null, editUrl: string): MineEntry[] {
  const path = normalizeEditUrl(editUrl);
  return parseMine(raw).filter((e) => e.editUrl !== path);
}

/** Tira uma playlist da lista deste aparelho. Sem armazenamento, não faz nada. */
export function forgetPlaylist(editUrl: string): void {
  writeStored(MINE_KEY, JSON.stringify(removeMine(readStored(MINE_KEY), editUrl)));
}
