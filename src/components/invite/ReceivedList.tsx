import Link from "next/link";
import { fillTitle } from "../account/OwnedList";
import { stackGap } from "../shared/css";

/** Uma linha de “Recebidas”: a da conta (com quem enviou e se está pausada) e a do aparelho (só o título). */
export type ReceivedRow = {
  slug: string;
  title: string;
  /** O nome que quem criou deu a si mesmo; `null` quando não se sabe (a lista do aparelho não guarda). */
  from: string | null;
  paused: boolean;
};

export type ReceivedLabels = {
  open: string;
  /** Com `{title}`, para o leitor de tela distinguir as linhas. */
  openNamed: string;
  untitled: string;
  /** Com `{name}`. */
  from: string;
  /** Sem nome de quem criou, na lista da conta. */
  someone: string;
  paused: string;
};

/**
 * As playlists que esta pessoa recebeu por convite, uma por linha: o título, de quem veio, “Pausada” se for o caso e
 * “Abrir” (`/p/<slug>`: o convite já está ligado à conta ou ao aparelho, então abre). Só marcação, sem estado: serve à
 * tela Conta e à página inicial de quem não tem conta.
 */
export function ReceivedList({
  rows,
  labels,
  showFrom = true,
}: {
  rows: readonly ReceivedRow[];
  labels: ReceivedLabels;
  /** A lista do aparelho não sabe de quem veio cada convite: não diz “de alguém” em todas as linhas. */
  showFrom?: boolean;
}) {
  return (
    <ul className="stack" style={{ ...stackGap(3), listStyle: "none", padding: 0 }}>
      {rows.map((row) => {
        const name = row.title || labels.untitled;
        return (
          <li
            key={row.slug}
            className="card card--quiet cluster"
            style={{ justifyContent: "space-between" }}
          >
            <span className="stack" style={stackGap(1)}>
              <strong>{name}</strong>
              <span className="cluster">
                {showFrom ? (
                  <span className="field__hint">
                    {row.from ? labels.from.replace("{name}", () => row.from!) : labels.someone}
                  </span>
                ) : null}
                {row.paused ? <span className="badge badge--warn">{labels.paused}</span> : null}
              </span>
            </span>
            <Link
              className="btn btn--sm"
              href={`/p/${row.slug}`}
              prefetch={false}
              aria-label={fillTitle(labels.openNamed, name)}
            >
              {labels.open}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
