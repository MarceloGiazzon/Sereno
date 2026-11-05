import Link from "next/link";
import type { TFunction } from "@/i18n";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";

/** Tela de uma frase só para a playlist que não existe (404) e a que foi removida. */
export function MessageScreen({
  t,
  title,
  hint,
  account,
  authEnabled,
}: HeaderAccount & { t: TFunction; title: string; hint?: string }) {
  return (
    <>
      <AppHeader t={t} account={account} authEnabled={authEnabled} />
      <main className="page stack">
        <h1 className="display">{title}</h1>
        {hint ? <p className="muted">{hint}</p> : null}
        <div>
          <Link className="btn" href="/">
            {t("listener.backHome")}
          </Link>
        </div>
      </main>
      <AppFooter t={t} />
    </>
  );
}
