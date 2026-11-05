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
