"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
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
const fill = (template: string, title: string) => template.replace("{title}", () => title);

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

/**
 * "Minhas playlists neste aparelho": o que está em `localStorage["sereno-mine"]`. No servidor (e
 * sem armazenamento) fica vazia, e a hidratação preenche; sem nenhuma playlist a seção some.
 */
export function MyPlaylists({ labels }: { labels: MyPlaylistsLabels }) {
  const raw = useSyncExternalStore(
    subscribeStored,
    () => readStored(MINE_KEY),
    () => null,
  );
  const entries = useMemo(() => parseMine(raw), [raw]);
  return <MyPlaylistsList entries={entries} labels={labels} />;
}
