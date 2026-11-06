import { stackGap } from "../shared/css";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";
import type { MessageKey, TFunction } from "@/i18n";

/** Data da última mudança no texto: muda junto com ele. */
export const PRIVACY_UPDATED = "2026-11-05";

export type PrivacyOperator = {
  name: string | null;
  email: string | null;
  /** A instância roda na Vercel (com a Neon): o texto nomeia os dois. */
  onVercel: boolean;
};

const EMAIL_SHAPE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** As seções de lista: uma frase de abertura, os itens e, se houver, uma frase de fecho. A ordem é a da página. */
type Section = {
  id: string;
  title: MessageKey;
  intro: MessageKey;
  items: readonly MessageKey[];
  outro?: MessageKey;
};

/** O que fica guardado: no servidor, na conta (opcional), nos convites e no aparelho. */
const STORED: readonly Section[] = [
  {
    id: "server",
    title: "privacy.server.title",
    intro: "privacy.server.intro",
    items: [
      "privacy.server.playlist",
      "privacy.server.editLink",
      "privacy.server.listener",
      "privacy.server.push",
      "privacy.server.reports",
      "privacy.server.replies",
    ],
    outro: "privacy.server.never",
  },
  {
    id: "account",
    title: "privacy.account.title",
    intro: "privacy.account.intro",
    items: [
      "privacy.account.data",
      "privacy.account.password",
      "privacy.account.providers",
      "privacy.account.sessions",
      "privacy.account.mail",
      "privacy.account.playlists",
    ],
  },
  {
    id: "invites",
    title: "privacy.invites.title",
    intro: "privacy.invites.intro",
    items: [
      "privacy.invites.what",
      "privacy.invites.seen",
      "privacy.invites.device",
      "privacy.invites.listener",
      "privacy.invites.revoke",
    ],
  },
  {
    id: "device",
    title: "privacy.device.title",
    intro: "privacy.device.intro",
    items: [
      "privacy.device.listenerCookie",
      "privacy.device.inviteCookie",
      "privacy.device.sessionCookie",
      "privacy.device.localeCookie",
      "privacy.device.storage",
    ],
    outro: "privacy.device.clear",
  },
];

/** Marca onde o e-mail entra na frase, para ele virar link sem o texto sair do dicionário. */
const SLOT = "\u0000";

const list = { listStyle: "disc", paddingInlineStart: "1.25em", margin: 0 } as const;

function Block({
  title,
  id,
  anchor,
  children,
}: {
  title: string;
  id: string;
  /** O `id` da seção, para um endereço com `#` (o Facebook exige `/privacidade#apagar`). */
  anchor?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={anchor} className="stack" style={stackGap(3)} aria-labelledby={`privacy-${id}`}>
      <h2 className="section-title" id={`privacy-${id}`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function ContactLine({ sentence, email }: { sentence: string; email: string }) {
  const [before = "", after = ""] = sentence.split(SLOT);
  // O e-mail vem do ambiente: só vira `mailto:` se tiver a forma de um endereço.
  return (
    <>
      {before}
      {EMAIL_SHAPE.test(email) ? <a href={`mailto:${email}`}>{email}</a> : email}
      {after}
    </>
  );
}

/** `/privacidade`: o que o servidor, a conta, os convites e o aparelho guardam, com quem se fala e por quanto tempo. */
export function PrivacyScreen({
  t,
  operator,
  account,
  authEnabled,
}: HeaderAccount & { t: TFunction; operator: PrivacyOperator }) {
  const date = new Intl.DateTimeFormat(t.locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${PRIVACY_UPDATED}T00:00:00Z`),
  );
  const email = operator.email;

  return (
    <>
      <AppHeader t={t} account={account} authEnabled={authEnabled} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="privacy-title">
          <p className="eyebrow">{t("privacy.eyebrow")}</p>
          <h1 className="display" id="privacy-title">
            {t("privacy.title")}
          </h1>
          <p className="muted">{t("privacy.lead")}</p>
          <p className="muted">{t("privacy.updated", { date })}</p>
        </section>

        <Block id="who" title={t("privacy.who.title")}>
          <p>
            {operator.name
              ? t("privacy.who.named", { name: operator.name })
              : t("privacy.who.unnamed")}
          </p>
          <p>
            {email === null ? (
              t("privacy.who.noContact")
            ) : (
              <ContactLine sentence={t("privacy.who.contact", { email: SLOT })} email={email} />
            )}
          </p>
        </Block>

        {STORED.map(({ id, title, intro, items, outro }) => (
          <Block key={id} id={id} title={t(title)}>
            <p>{t(intro)}</p>
            <ul className="stack" style={{ ...stackGap(2), ...list }}>
              {items.map((key) => (
                <li key={key}>{t(key)}</li>
              ))}
            </ul>
            {outro ? <p>{t(outro)}</p> : null}
          </Block>
        ))}

        <Block id="third" title={t("privacy.third.title")}>
          <ul className="stack" style={{ ...stackGap(2), ...list }}>
            <li>{t("privacy.third.covers")}</li>
            <li>{t("privacy.third.lookup")}</li>
            <li>{t("privacy.third.push")}</li>
            <li>{t("privacy.third.login")}</li>
            <li>{t("privacy.third.mail")}</li>
            <li>{t("privacy.third.links")}</li>
            <li>{t(operator.onVercel ? "privacy.third.hostVercel" : "privacy.third.host")}</li>
          </ul>
        </Block>

        <Block id="time" title={t("privacy.time.title")}>
          <ul className="stack" style={{ ...stackGap(2), ...list }}>
            <li>{t("privacy.time.keep")}</li>
            <li>{t("privacy.time.delete")}</li>
            <li>{t("privacy.time.account")}</li>
            <li>{t("privacy.time.moderation")}</li>
            <li>{t("privacy.time.backups")}</li>
          </ul>
        </Block>

        <Block id="rights" title={t("privacy.rights.title")}>
          <p>{t("privacy.rights.body")}</p>
          <p>{t("privacy.rights.how")}</p>
        </Block>

        {/* O Facebook pede um endereço de “instruções de exclusão de dados”: /privacidade#apagar (12 · 14.2). */}
        <Block id="apagar" anchor="apagar" title={t("privacy.delete.title")}>
          <ul className="stack" style={{ ...stackGap(2), ...list }}>
            <li>{t("privacy.delete.playlist")}</li>
            <li>{t("privacy.delete.invites")}</li>
            <li>{t("privacy.delete.account")}</li>
            <li>{t("privacy.delete.facebook")}</li>
            <li>{t("privacy.delete.request")}</li>
          </ul>
        </Block>
      </main>
      <AppFooter t={t} />
    </>
  );
}
