import type { TFunction } from "@/i18n";
import { ThemeToggle } from "./ThemeToggle";

/** Rodapé com o seletor de tema. Em página larga (`.page--wide`) o CSS o alarga sozinho. */
export function AppFooter({ t }: { t: TFunction }) {
  return (
    <footer className="app-footer">
      <span>{t("app.footer")}</span>
      <ThemeToggle
        labels={{ auto: t("theme.auto"), light: t("theme.light"), dark: t("theme.dark") }}
      />
    </footer>
  );
}
