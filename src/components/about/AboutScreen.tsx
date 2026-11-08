import Link from "next/link";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";
import { stackGap, cssVars } from "../shared/css";
import type { MessageKey, TFunction } from "@/i18n";

/** As três etapas do bilhete: a frase de exemplo, o rótulo e o quanto da espera já passou. */
const STAGES = [
  { note: "about.demo.s1", label: "about.demo.stage1", value: "4%" },
  { note: "about.demo.s2", label: "about.demo.stage2", value: "55%" },
  { note: "about.demo.s3", label: "about.demo.stage3", value: "100%" },
] as const satisfies readonly { note: MessageKey; label: MessageKey; value: string }[];

const PRINCIPLES = ["nosignup", "nokeys", "nospoiler", "links"] as const;

function List({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div className="card stack" style={stackGap(3)}>
      <h3 className="section-title">{title}</h3>
      <ol className="stack muted" style={{ ...stackGap(2), paddingLeft: "1.2em" }}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
    </div>
  );
}

/**
 * `/sobre`: o que é o Sereno, como o bilhete se organiza (três quadros fixos, com uma frase de exemplo
 * que não é de playlist nenhuma), para quem cria e para quem ouve, e o que ele promete.
 */
export function AboutScreen({ t, account, authEnabled }: HeaderAccount & { t: TFunction }) {
  const finalWords = t("about.demo.s3").split(" ");

  return (
    <>
      <AppHeader t={t} wide account={account} authEnabled={authEnabled} />
      <main className="page page--wide stack" style={stackGap(7)}>
        {/* O espaço entre as seções vem do `main`: quem não é o primeiro filho não pode redefinir o seu `--stack-gap`, então o das seções fica numa div de dentro. */}
        <section aria-labelledby="about-title">
          <div className="stack about-text" style={stackGap(3)}>
            <p className="eyebrow">{t("about.eyebrow")}</p>
            <h1 className="display" id="about-title">
              {t("about.title")}
            </h1>
            <p className="muted">{t("about.lead")}</p>
            <div>
              <Link className="btn btn--primary" href="/nova">
                {t("home.cta")}
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="about-demo">
          <div className="stack" style={stackGap(4)}>
            <div className="stack about-text" style={stackGap(2)}>
              <h2 className="section-title" id="about-demo">
                {t("about.demo.title")}
              </h2>
              <p className="muted">{t("about.demo.lead")}</p>
            </div>
            <div className="about-stages">
              {STAGES.map(({ note, label, value }, index) => {
                const words = t(note).split(" ");
                const whole = index === STAGES.length - 1;
                return (
                  <figure className="card stack about-stage" style={stackGap(3)} key={note}>
                    <div className="meter" aria-hidden="true">
                      <div className="meter__bar" style={cssVars({ "--value": value })} />
                    </div>
                    {/* Os quadros embaralhados são só figura: o rótulo diz o que se vê. */}
                    <p
                      className={`scramble${whole ? " is-complete" : ""}`}
                      aria-hidden={whole ? undefined : "true"}
                    >
                      {words.map((word, i) => (
                        <span
                          className={`scramble__word${whole || word === finalWords[i] ? " is-settled" : ""}`}
                          key={i}
                        >
                          {word}
                        </span>
                      ))}
                    </p>
                    <figcaption className="text-s subtle">{t(label)}</figcaption>
                  </figure>
                );
              })}
            </div>
          </div>
        </section>

        <section className="about-pair" aria-label={t("home.how")}>
          <List
            title={t("about.make.title")}
            items={[t("about.make.a"), t("about.make.b"), t("about.make.c")]}
          />
          <List
            title={t("about.listen.title")}
            items={[t("about.listen.a"), t("about.listen.b"), t("about.listen.c")]}
          />
        </section>

        <section aria-labelledby="about-promises">
          <div className="stack" style={stackGap(4)}>
            <h2 className="section-title" id="about-promises">
              {t("about.principles.title")}
            </h2>
            <div className="about-quad">
              {PRINCIPLES.map((key) => (
                <div className="stack" style={stackGap(1)} key={key}>
                  <h3 className="about-promise">{t(`about.principles.${key}.title`)}</h3>
                  <p className="muted">{t(`about.principles.${key}.text`)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="about-open">
          <div className="card stack" style={stackGap(3)}>
            <h2 className="section-title" id="about-open">
              {t("about.open.title")}
            </h2>
            <p className="muted">{t("about.open.text")}</p>
          </div>
        </section>

        <section aria-labelledby="about-final">
          <div className="stack about-text" style={stackGap(3)}>
            <h2 className="section-title" id="about-final">
              {t("about.final.title")}
            </h2>
            <div>
              <Link className="btn btn--primary" href="/nova">
                {t("home.cta")}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <AppFooter t={t} />
    </>
  );
}
