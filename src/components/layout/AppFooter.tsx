import Link from "next/link";
import type { ReactNode } from "react";
import { AVAILABLE_LOCALES, LOCALE_COOKIE, type Locale, type TFunction } from "@/i18n";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

const LOCALE_NAMES: Record<Locale, string> = { "pt-BR": "Português", es: "Español", en: "English" };

/**
 * Rodapé em dois grupos que quebram sozinhos: o texto e "Privacidade" (`.app-footer__meta`) e os
 * controles (`.app-footer__controls`), que são os `children` (a página do ouvinte põe aqui o
 * "Denunciar"), o seletor de língua (só as que têm tradução) e o de tema. Em página larga
 * (`.page--wide`) o CSS o alarga sozinho. Diverge do protótipo de propósito: ele não tem língua nem
 * privacidade.
 */
export function AppFooter({ t, children }: { t: TFunction; children?: ReactNode }) {
  return (
    <footer className="app-footer">
      <div className="app-footer__meta">
        <span>{t("app.footer")}</span>
        <Link className="app-footer__link" href="/privacidade">
          {t("privacy.link")}
        </Link>
      </div>
      <div className="app-footer__controls">
        {children}
        <LocaleSwitcher
          label={t("locale.label")}
          cookieName={LOCALE_COOKIE}
          current={t.locale}
          options={AVAILABLE_LOCALES.map((locale) => ({ locale, name: LOCALE_NAMES[locale] }))}
        />
        <ThemeToggle
          labels={{ auto: t("theme.auto"), light: t("theme.light"), dark: t("theme.dark") }}
        />
      </div>
    </footer>
  );
}
