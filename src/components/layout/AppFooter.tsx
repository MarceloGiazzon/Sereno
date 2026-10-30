import type { ReactNode } from "react";
import type { TFunction } from "@/i18n";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Rodapé com o seletor de tema. Em página larga (`.page--wide`) o CSS o alarga sozinho. `children`
 * ficam entre o texto e o tema (a página do ouvinte põe aqui o "Denunciar").
 */
export function AppFooter({ t, children }: { t: TFunction; children?: ReactNode }) {
  return (
    <footer className="app-footer">
      <span>{t("app.footer")}</span>
      {children}
      <ThemeToggle
        labels={{ auto: t("theme.auto"), light: t("theme.light"), dark: t("theme.dark") }}
      />
    </footer>
  );
}
