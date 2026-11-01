import Link from "next/link";
import type { ReactNode } from "react";
import { AVAILABLE_LOCALES, LOCALE_COOKIE, type Locale, type TFunction } from "@/i18n";
import { LocaleSwitcher } from "./LocaleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

const LOCALE_NAMES: Record<Locale, string> = { "pt-BR": "Português", es: "Español", en: "English" };

/**
 * Rodapé com o seletor de língua (só as que têm tradução) e o de tema. Em página larga (`.page--wide`) o CSS o alarga sozinho. `children`
 * ficam entre o texto e o tema (a página do ouvinte põe aqui o "Denunciar").
 */
export function AppFooter({ t, children }: { t: TFunction; children?: ReactNode }) {
  return (
    <footer className="app-footer">
      <span>{t("app.footer")}</span>
      <Link href="/privacidade" style={{ color: "inherit" }}>
        {t("privacy.link")}
      </Link>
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
    </footer>
  );
}
