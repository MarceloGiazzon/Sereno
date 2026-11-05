import { readStored, writeStored } from "../shared/browser";

/**
 * A lista “Recebidas neste aparelho” (M9, 12 · 11.8): os convites que este aparelho abriu **sem conta**, no
 * `localStorage`. É o segundo registro: o principal é o cookie `sereno_i_<slug>`, que o Safari não apaga depois de 7
 * dias sem visita como faz com o `localStorage`. Serve para a lista da página inicial e para trazer os convites para a
 * conta quando a pessoa entrar (T130).
 */
export const RECEIVED_KEY = "sereno-received";

/** Mais que isto ninguém tem; limita o que a tela desenha mesmo que o armazenamento tenha sido adulterado. */
export const MAX_RECEIVED = 100;

export type ReceivedEntry = {
  /** O endereço da playlist (`/p/<slug>`). */
  slug: string;
  /** O título como era quando o convite foi aberto, cortado em 80. */
  title: string;
  /** O token do aparelho, o mesmo do cookie: o servidor só o compara por hash. */
  claimToken: string;
  /** Data ISO de quando foi aberto. */
  claimedAt: string;
};

/** O formato de `newToken()`: 24 caracteres base62. O que não tem essa forma nem vai ao servidor. */
const TOKEN_SHAPE = /^[0-9A-Za-z]{24}$/;
// Mesmo formato de `isSlug`, em `server/http/respond.ts` (um componente cliente não importa do servidor).
const SLUG_SHAPE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAX_TITLE = 80;
const EPOCH = new Date(0).toISOString();

/** O que está no `localStorage` pode ter sido editado à mão ou vir de outra versão: cada item é conferido. */
function toEntry(item: unknown): ReceivedEntry | null {
  if (typeof item !== "object" || item === null) return null;
  const raw = item as Record<string, unknown>;
  if (typeof raw.slug !== "string" || !SLUG_SHAPE.test(raw.slug)) return null;
  if (typeof raw.claimToken !== "string" || !TOKEN_SHAPE.test(raw.claimToken)) return null;
  const claimedAt =
    typeof raw.claimedAt === "string" && Number.isFinite(Date.parse(raw.claimedAt))
      ? raw.claimedAt
      : EPOCH;
  return {
    slug: raw.slug,
    claimToken: raw.claimToken,
    title: typeof raw.title === "string" ? raw.title.trim().slice(0, MAX_TITLE) : "",
    claimedAt,
  };
}

/** Lê o valor bruto. Nunca lança: lixo, JSON quebrado e `null` dão lista vazia. A mais recente primeiro. */
export function parseReceived(raw: string | null): ReceivedEntry[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const bySlug = new Map<string, ReceivedEntry>();
  for (const item of data.slice(0, MAX_RECEIVED)) {
    const entry = toEntry(item);
    if (entry && !bySlug.has(entry.slug)) bySlug.set(entry.slug, entry);
  }
  return [...bySlug.values()].sort((a, b) => Date.parse(b.claimedAt) - Date.parse(a.claimedAt));
}

/** A lista com `entry` no lugar de quem tem o mesmo `slug` (um convite novo da mesma playlist substitui o antigo). */
export function upsertReceived(raw: string | null, entry: ReceivedEntry): ReceivedEntry[] {
  const clean = toEntry(entry);
  const current = parseReceived(raw);
  if (!clean) return current;
  return [clean, ...current.filter((e) => e.slug !== clean.slug)].slice(0, MAX_RECEIVED);
}

/** Só os tokens, na ordem da lista, para `POST /api/me/claims` (no máximo 200 por pedido, T130). */
export function tokensOf(entries: readonly ReceivedEntry[]): string[] {
  return entries.map((entry) => entry.claimToken);
}

/** Lê a lista deste aparelho. Sem armazenamento, vazia. */
export const readReceived = (): ReceivedEntry[] => parseReceived(readStored(RECEIVED_KEY));

/** Grava (ou troca) um convite aberto. Sem armazenamento, não faz nada (o cookie continua valendo). */
export function addReceived(entry: ReceivedEntry): void {
  writeStored(RECEIVED_KEY, JSON.stringify(upsertReceived(readStored(RECEIVED_KEY), entry)));
}

/** Os tokens de todos os convites deste aparelho. */
export const receivedTokens = (): string[] => tokensOf(readReceived());
