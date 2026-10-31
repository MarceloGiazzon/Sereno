import Link from "next/link";
import type { Translate } from "@/i18n";

/** Cabeçalho fixo: a marca à esquerda e, à direita, o que a página quiser (um selo, por exemplo). */
export function AppHeader({
  t,
  wide,
  children,
}: {
  t: Translate;
  wide?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <header className={`app-header${wide ? " app-header--wide" : ""}`}>
      <div className="app-header__inner">
        <Link className="brand" href="/">
          <span className="brand__mark" aria-hidden="true"></span>
          {t("app.brand")}
        </Link>
        {children}
      </div>
    </header>
  );
}
