import { parseReceived, tokensOf as receivedTokensOf } from "../invite/receivedStore";
import type { MineEntry } from "../editor/myPlaylistsStore";

// As regras de “Trazer do aparelho” (T125), sem React nem navegador, para serem testadas.

/** O caminho `/e/<token>` guardado em `sereno-mine` vira o token que a API espera. */
export const tokenOf = (editUrl: string) => editUrl.slice("/e/".length);

/**
 * O que o aparelho guarda e a conta ainda não tem: fora quem já foi mandado nesta visita e quem já aparece na conta
 * (pelo `slug`; uma entrada sem `slug` ainda não foi lida pelo editor, então não dá para saber e ela fica).
 */
export function pendingEntries(
  entries: readonly MineEntry[],
  ownedSlugs: readonly string[],
  sent: ReadonlySet<string>,
): MineEntry[] {
  const owned = new Set(ownedSlugs);
  return entries.filter(
    (entry) => !sent.has(entry.editUrl) && !(entry.slug !== "" && owned.has(entry.slug)),
  );
}

export type AttachMessages = {
  doneOne: string;
  /** Com `{n}`. */
  doneMany: string;
  none: string;
  skipped: string;
};

/**
 * O que dizer depois de mandar `sentCount` links e o servidor devolver `attached`: quantas foram para a conta e, se
 * sobraram, que ficam só no aparelho. Não aponta quais (a API também não).
 */
export function attachOutcome(
  sentCount: number,
  attached: number,
  messages: AttachMessages,
): string {
  if (attached <= 0) return messages.none;
  const done =
    attached === 1 ? messages.doneOne : messages.doneMany.replace("{n}", String(attached));
  return sentCount > attached ? `${done} ${messages.skipped}` : done;
}

/** A marca de `sessionStorage` com o que já foi mandado a `POST /api/me/claims` nesta sessão. */
export const CLAIMS_MARK = "sereno-claims-sent";

/** O valor da marca para uma lista de tokens já mandada: a própria lista. */
export const claimsMark = (tokens: readonly string[]): string => tokens.join(",");

/**
 * Os tokens de convite do aparelho (`sereno-received`) que ainda valem mandar à conta: nenhum se a lista é a mesma
 * da última vez nesta sessão (a marca é a própria lista), ou se está vazia. Se um convite novo entrou na lista, manda
 * de novo. O armazém já guarda no máximo 100, bem abaixo dos 200 que a rota aceita.
 */
export function claimsToSend(receivedRaw: string | null, mark: string | null): string[] | null {
  const tokens = receivedTokensOf(parseReceived(receivedRaw));
  if (tokens.length === 0) return null;
  return mark === claimsMark(tokens) ? null : tokens;
}

/** O que dizer depois de passar `attached` convites para a conta (nada se nenhum). */
export function claimsOutcome(
  attached: number,
  messages: { one: string; many: string },
): string | null {
  if (attached <= 0) return null;
  return attached === 1 ? messages.one : messages.many.replace("{n}", String(attached));
}
