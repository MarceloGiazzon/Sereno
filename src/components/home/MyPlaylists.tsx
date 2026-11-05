"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import type { OwnedItem } from "@/server/views/account";
import { OwnedList, fillTitle, type OwnedLabels } from "../account/OwnedList";
import { MINE_KEY, parseMine, type MineEntry } from "../editor/myPlaylistsStore";
import { readStored, subscribeStored } from "../shared/browser";
import { stackGap } from "../shared/css";

export type MyPlaylistsLabels = {
  title: string;
  hint: string;
  edit: string;
  open: string;
  /** Com `{title}`, para o leitor de tela distinguir as linhas ("Editar “Dezembro”"). */
  editNamed: string;
  openNamed: string;
  draft: string;
  untitled: string;
};

/** Sem `$&` e companhia: o título vem do `localStorage` e não pode virar padrão de substituição. */
const fill = fillTitle;

/** As linhas da lista. Separada de `MyPlaylists` para a marcação poder ser testada sem navegador. */
export function MyPlaylistsList({
  entries,
  labels,
}: {
  entries: MineEntry[];
  labels: MyPlaylistsLabels;
}) {
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="mine-title">
      <div className="stack" style={stackGap(3)}>
        <h2 className="section-title" id="mine-title">
          {labels.title}
        </h2>
        <ul className="stack" style={{ ...stackGap(3), listStyle: "none", padding: 0 }}>
          {entries.map((entry) => {
            const name = entry.title || labels.untitled;
            return (
              <li
                key={entry.editUrl}
                className="card cluster"
                style={{ justifyContent: "space-between" }}
              >
                <span className="cluster">
                  <strong>{name}</strong>
                  {entry.published ? null : <span className="badge">{labels.draft}</span>}
                </span>
                <span className="cluster">
                  <Link
                    className="btn btn--sm"
                    href={entry.editUrl}
                    prefetch={false}
                    aria-label={fill(labels.editNamed, name)}
                  >
                    {labels.edit}
                  </Link>
                  {entry.published ? (
                    <Link
                      className="btn btn--ghost btn--sm"
                      href={`/p/${entry.slug}`}
                      prefetch={false}
                      aria-label={fill(labels.openNamed, name)}
                    >
                      {labels.open}
                    </Link>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="field__hint">{labels.hint}</p>
      </div>
    </section>
  );
}

/** O que a página inicial mostra de quem entrou (M9, T125): a lista da conta, já cortada, e o que só o aparelho tem. */
export type HomeAccount = {
  /** As mais recentes da conta (a página corta em 5). */
  items: OwnedItem[];
  /** Quantas a conta tem ao todo: com mais do que `items`, aparece “Ver todas”. */
  total: number;
  /** Os `slug` de **todas** as da conta: o que o aparelho guarda e já está nela não se repete em “Neste aparelho”. */
  slugs: string[];
  labels: OwnedLabels & { title: string; seeAll: string; thisDevice: string };
};

/**
 * A marcação da área “Minhas playlists” da página inicial, separada do armazenamento para ser testada. Sem conta (ou
 * com a conta vazia) é a lista do aparelho de sempre. Com playlists na conta, ela vem primeiro, lida da conta, e o
 * aparelho vira “Neste aparelho”, só com o que a conta ainda não tem.
 */
export function HomePlaylists({
  entries,
  labels,
  account,
}: {
  entries: MineEntry[];
  labels: MyPlaylistsLabels;
  account: HomeAccount | null;
}) {
  if (!account || account.items.length === 0) {
    return <MyPlaylistsList entries={entries} labels={labels} />;
  }
  const owned = new Set(account.slugs);
  // Uma entrada sem slug (o editor ainda não a leu) nunca está no conjunto, então fica.
  const local = entries.filter((entry) => !owned.has(entry.slug));
  const { title, seeAll, thisDevice, ...ownedLabels } = account.labels;
  return (
    <>
      <section aria-labelledby="owned-title">
        <div className="stack" style={stackGap(3)}>
          <h2 className="section-title" id="owned-title">
            {title}
          </h2>
          <OwnedList items={account.items} labels={ownedLabels} />
          {account.total > account.items.length ? (
            <div>
              <Link className="btn btn--ghost btn--sm" href="/conta">
                {`${seeAll} (${account.total})`}
              </Link>
            </div>
          ) : null}
        </div>
      </section>
      <MyPlaylistsList entries={local} labels={{ ...labels, title: thisDevice }} />
    </>
  );
}

/**
 * "Minhas playlists neste aparelho": o que está em `localStorage["sereno-mine"]`. No servidor (e
 * sem armazenamento) fica vazia, e a hidratação preenche; sem nenhuma playlist a seção some.
 */
export function MyPlaylists({
  labels,
  account = null,
}: {
  labels: MyPlaylistsLabels;
  account?: HomeAccount | null;
}) {
  const raw = useSyncExternalStore(
    subscribeStored,
    () => readStored(MINE_KEY),
    () => null,
  );
  const entries = useMemo(() => parseMine(raw), [raw]);
  return <HomePlaylists entries={entries} labels={labels} account={account} />;
}
