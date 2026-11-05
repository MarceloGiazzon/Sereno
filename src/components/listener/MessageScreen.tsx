import Link from "next/link";
import type { TFunction } from "@/i18n";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader, type HeaderAccount } from "../layout/AppHeader";

/** Um botão a mais na tela de mensagem (por exemplo, “Entrar” numa playlist só para convidados). */
export type MessageAction = { label: string; href: string };

/**
 * Tela de uma frase só para a playlist que não existe (404), a que foi removida, a pausada e a que é só para
 * convidados. `actions` vêm antes de “Ir para o início”.
 */
export function MessageScreen({
  t,
  title,
  hint,
  actions = [],
  account,
  authEnabled,
}: HeaderAccount & { t: TFunction; title: string; hint?: string; actions?: MessageAction[] }) {
  return (
    <>
      <AppHeader t={t} account={account} authEnabled={authEnabled} />
      <main className="page stack">
        <h1 className="display">{title}</h1>
        {hint ? <p className="muted">{hint}</p> : null}
        <div className="cluster">
          {actions.map((action) => (
            <Link
              key={action.href}
              className="btn btn--primary"
              href={action.href}
              prefetch={false}
            >
              {action.label}
            </Link>
          ))}
          <Link className="btn" href="/">
            {t("listener.backHome")}
          </Link>
        </div>
      </main>
      <AppFooter t={t} />
    </>
  );
}
