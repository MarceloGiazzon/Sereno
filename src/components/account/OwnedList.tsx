import Link from "next/link";
import type { OwnedItem } from "@/server/views/account";
import { stackGap } from "../shared/css";

/** Os textos da lista “Minhas playlists” da conta, tirados do dicionário no servidor. */
export type OwnedLabels = {
  edit: string;
  open: string;
  /** Com `{title}`, para o leitor de tela distinguir as linhas (“Editar “Dezembro””). */
  editNamed: string;
  openNamed: string;
  untitled: string;
  status: Record<OwnedItem["status"], string>;
  inviteOnly: string;
  trackOne: string;
  /** Com `{n}`. */
  trackMany: string;
};

/** Sem `$&` e companhia: o título é da pessoa e não pode virar padrão de substituição. */
export const fillTitle = (template: string, title: string) =>
  template.replace("{title}", () => title);

const STATUS_BADGE: Record<OwnedItem["status"], string> = {
  draft: "badge",
  published: "badge badge--accent",
  paused: "badge badge--warn",
  removed: "badge badge--warn",
};

/**
 * As playlists da conta, uma por linha: título, selo do estado, quantas faixas e os links “Editar” (o editor abre
 * por `/e/<id>`, sem o link de edição) e “Abrir” (só quando há página pública). Só marcação, sem estado: serve à
 * tela Conta e à página inicial.
 */
export function OwnedList({ items, labels }: { items: readonly OwnedItem[]; labels: OwnedLabels }) {
  return (
    <ul className="stack" style={{ ...stackGap(3), listStyle: "none", padding: 0 }}>
      {items.map((item) => {
        const name = item.title || labels.untitled;
        const tracks =
          item.trackCount === 1
            ? labels.trackOne
            : labels.trackMany.replace("{n}", String(item.trackCount));
        return (
          <li
            key={item.id}
            className="card card--quiet cluster"
            style={{ justifyContent: "space-between" }}
          >
            <span className="stack" style={stackGap(1)}>
              <strong>{name}</strong>
              <span className="cluster">
                <span className={STATUS_BADGE[item.status]}>{labels.status[item.status]}</span>
                {item.audience === "invite" ? (
                  <span className="badge">{labels.inviteOnly}</span>
                ) : null}
                <span className="field__hint">{tracks}</span>
              </span>
            </span>
            <span className="cluster">
              <Link
                className="btn btn--sm"
                href={`/e/${item.id}`}
                prefetch={false}
                aria-label={fillTitle(labels.editNamed, name)}
              >
                {labels.edit}
              </Link>
              {item.publicUrl ? (
                <a
                  className="btn btn--ghost btn--sm"
                  href={item.publicUrl}
                  aria-label={fillTitle(labels.openNamed, name)}
                >
                  {labels.open}
                </a>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
