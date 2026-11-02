import type { TFunction } from "@/i18n";
import type { ListenerEpilogue } from "@/server/views/listener";
import { Icon } from "../icons/Icon";
import { stackGap } from "../shared/css";
import { Countdown } from "../shared/Countdown";

/**
 * O epílogo (T76): um último bilhete, sem música, no dia seguinte ao da última faixa. Antes da hora a
 * view só traz o horário, e o cartão é a contagem; depois, o bilhete assinado. Não se embaralha.
 */
export function Epilogue({
  epilogue,
  creatorName,
  serverNow,
  t,
}: {
  epilogue: ListenerEpilogue;
  creatorName: string | null;
  /** A hora do servidor nesta resposta (`ListenerView.serverNow`). */
  serverNow: string;
  t: TFunction;
}) {
  if (!("body" in epilogue)) {
    return (
      <section
        className="card card--quiet stack"
        style={stackGap(4)}
        aria-labelledby="epilogue-title"
      >
        <div className="section-head">
          <p className="eyebrow" id="epilogue-title">
            {t("epilogue.title")}
          </p>
          <span className="badge">
            <Icon name="lock" />
            {t("listener.locked")}
          </span>
        </div>
        <p className="text-s muted">{t("epilogue.upcoming")}</p>
        <div>
          <p className="text-s subtle">{t("listener.arrivesIn")}</p>
          <Countdown
            targetIso={epilogue.releaseAt}
            serverNowIso={serverNow}
            daysTemplate={t("listener.days", { n: "{n}" })}
          />
        </div>
      </section>
    );
  }

  return (
    <section className="card stack" style={stackGap(4)} aria-labelledby="epilogue-title">
      <p className="eyebrow" id="epilogue-title">
        {t("epilogue.title")}
      </p>
      <figure className="stack" style={stackGap(2)}>
        <blockquote className="note">{epilogue.body}</blockquote>
        {creatorName ? <figcaption className="note__by">— {creatorName}</figcaption> : null}
      </figure>
    </section>
  );
}
