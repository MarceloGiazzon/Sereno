import { resolveSession } from "../auth/sessions";
import { db } from "../db/client";
import { notFound } from "./errors";
import { isUuid, readSessionToken } from "./respond";
import { TOKEN_SHAPE } from "../security/tokens";

/**
 * O que abre o editor (ADR 0005, D12): ou o **token de edição** (24 caracteres, o link `/e/<token>` de sempre) ou o
 * **id da playlist com a sessão do dono**. Todas as rotas `/api/edit/<chave>/…` e as páginas `/e/<chave>` aceitam as duas
 * coisas e reaproveitam o mesmo serviço. `userId` é a conta da sessão do pedido, se houver: no token serve para
 * “Guardar na minha conta”; no dono é a prova de que a playlist é dela.
 */
export type EditorKey =
  | { kind: "token"; token: string; userId: string | null }
  | { kind: "owner"; playlistId: string; userId: string };

/** O token como chave, sem sessão (testes, o seed e quem só tem o link). */
export const tokenKey = (token: string, userId: string | null = null): EditorKey => ({
  kind: "token",
  token,
  userId,
});

/**
 * O segmento `[token]` da URL (e o cookie da sessão) viram uma chave. Qualquer outra coisa é **404**, igual a um token
 * errado: um uuid sem a sessão de quem é dono não diz se a playlist existe.
 */
export async function resolveEditorKey(
  segment: string,
  sessionToken: string | undefined,
  now: Date,
): Promise<EditorKey> {
  const isToken = TOKEN_SHAPE.test(segment);
  const owner = isUuid(segment);
  if (!isToken && !owner) throw notFound();
  // Uma consulta só, e só para quem tem o cookie da sessão (`resolveSession` nem vai ao banco sem ele).
  const session = await resolveSession(db, sessionToken, now);
  if (isToken) return { kind: "token", token: segment, userId: session?.user.id ?? null };
  if (!session) throw notFound();
  return { kind: "owner", playlistId: segment.toLowerCase(), userId: session.user.id };
}

/** Como `resolveEditorKey`, lendo a sessão do cabeçalho `Cookie` do pedido (as rotas da API). */
export function editorKeyFrom(segment: string, headers: Headers, now: Date): Promise<EditorKey> {
  return resolveEditorKey(segment, readSessionToken(headers), now);
}
