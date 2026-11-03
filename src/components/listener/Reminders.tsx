import type { TFunction } from "@/i18n";
import { Icon } from "../icons/Icon";
import { cssVars, stackGap } from "../shared/css";
import { NotifyButton } from "./NotifyButton";

/**
 * "Receber avisos": os dois lembretes de uma faixa que ainda não chegou, o `.ics` com um alarme por
 * faixa e o aviso por push. Fica depois da faixa do dia e da próxima (T83): quem abre a página quer
 * ouvir primeiro. Recebe só o slug e o `t`; nada de faixa.
 */
export function Reminders({ slug, t }: { slug: string; t: TFunction }) {
  return (
    <section aria-labelledby="reminders-title">
      {/* O `--stack-gap` vai no div de dentro: na própria `section` ele também mudaria a margem de cima dela. */}
      <div className="stack" style={stackGap(3)}>
        <h2 className="section-title" id="reminders-title">
          {t("listener.reminders")}
        </h2>
        <p className="text-s muted">{t("listener.calendarHint")}</p>
        <div className="cluster" style={cssVars({ "--cluster-gap": "var(--space-3)" })}>
          <a
            className="btn btn--sm"
            href={`/p/${slug}/calendario.ics`}
            download={`sereno-${slug}.ics`}
          >
            <Icon name="calendar" />
            {t("listener.calendar")}
          </a>
          <NotifyButton
            slug={slug}
            labels={{
              notify: t("listener.notify"),
              on: t("listener.notifyOn"),
              off: t("listener.notifyOff"),
              turningOn: t("listener.notifyTurningOn"),
              turningOff: t("listener.notifyTurningOff"),
              denied: t("listener.notifyDenied"),
              error: t("listener.notifyError"),
              ios: t("listener.notifyIos"),
              install: {
                title: t("listener.install.title"),
                lead: t("listener.install.lead"),
                titleIpad: t("listener.install.titleIpad"),
                leadIpad: t("listener.install.leadIpad"),
                steps: [
                  t("listener.install.step1"),
                  t("listener.install.step2"),
                  t("listener.install.step3", { action: t("listener.notify") }),
                ],
                dismiss: t("listener.install.dismiss"),
              },
            }}
          />
        </div>
      </div>
    </section>
  );
}
