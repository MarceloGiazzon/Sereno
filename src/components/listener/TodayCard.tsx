import { openTargets } from "@/core/links";
import type { MessageKey, TFunction } from "@/i18n";
import type { ListenerTrack } from "@/server/views/listener";
import { Icon, type IconName } from "../icons/Icon";
import { stackGap } from "../shared/css";
import { CoverImage, coverFallback } from "./CoverImage";
import type { ListenerFormat } from "./format";

type Released = Extract<ListenerTrack, { phase: "released" }>;

const ICONS = {
  "youtube-app": "play",
  "youtube-browser": "globe",
  "spotify-app": "arrow",
  brave: "arrow",
} as const satisfies Record<string, IconName>;

/**
 * Botões de abrir, ainda estáticos: links `https` simples, com os destinos de computador. A T33
 * troca isto pelo `OpenButtons` cliente, que escolhe o destino pelo aparelho.
 */
function OpenLinks({ links, t }: { links: Released["links"]; t: TFunction }) {
  const hasLink = links.youtube !== undefined || links.spotify !== undefined;
  if (!hasLink) return null;

  const { buttons } = openTargets(links, "desktop", { inBrave: false });
  const main = buttons.filter((button) => button.primary);
  const more = buttons.filter((button) => !button.primary);

  const link = (button: (typeof buttons)[number], className: string) => (
    <a
      key={button.kind}
      className={className}
      href={button.href}
      rel="noopener noreferrer"
      data-open={button.kind}
    >
      <Icon name={ICONS[button.kind]} />
      {t(button.labelKey as MessageKey)}
    </a>
  );

  return (
    <>
      {main.map((button, i) =>
        link(button, i === 0 ? "btn btn--primary btn--block" : "btn btn--block"),
      )}
      {more.length > 0 ? (
        <details className="disclosure">
          <summary>
            {t("open.more")} <Icon name="chevron" />
          </summary>
          <div className="disclosure__body stack" style={stackGap(2)}>
            {more.map((button) => link(button, "btn btn--block"))}
          </div>
        </details>
      ) : null}
    </>
  );
}

/** A faixa liberada mais recente: capa, título, o bilhete como foi escrito e como abrir a música. */
export function TodayCard({
  track,
  creatorName,
  today,
  t,
  fmt,
}: {
  track: Released;
  creatorName: string | null;
  /** "Hoje" (a faixa chegou há menos de um dia) ou "Última faixa". */
  today: boolean;
  t: TFunction;
  fmt: ListenerFormat;
}) {
  const label = t(today ? "listener.today" : "listener.latest", { n: track.position });
  const cover = coverFallback(track.title, track.artist);

  return (
    <section className="card stack" style={stackGap(5)} aria-labelledby="today-title">
      <div className="section-head">
        <p className="eyebrow">{label}</p>
        <span className="badge badge--accent">
          <span className="badge__dot"></span>
          {t("listener.releasedAt", { time: fmt.time(track.releaseAt) })}
        </span>
      </div>

      <div className="track">
        <CoverImage url={track.coverUrl} {...cover} />
        <div>
          <h2 className="track__title" id="today-title">
            {track.title}
          </h2>
          <p className="track__artist">{track.artist}</p>
        </div>
      </div>

      {track.note ? (
        <figure className="stack" style={stackGap(2)}>
          <blockquote className="note">{track.note}</blockquote>
          {creatorName ? <figcaption className="note__by">— {creatorName}</figcaption> : null}
        </figure>
      ) : null}

      <div className="stack" style={stackGap(2)}>
        <OpenLinks links={track.links} t={t} />
        <p className="text-xs subtle center">{t("listener.lockScreenHint")}</p>
      </div>
    </section>
  );
}
