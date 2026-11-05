import Link from "next/link";
import type { Translate } from "@/i18n";
import { SignInLink } from "./SignInLink";

/**
 * O que o cabeçalho sabe da conta (ADR 0005, D13): só o nome, para o link “Conta”. **Nunca** o e-mail, o
 * id nem a sessão: esta prop chega a componentes cliente e vai para o HTML de qualquer página.
 */
export type HeaderAccount = {
  account?: { displayName: string } | null;
  /** A instância tem alguma forma de entrar. Sem conta e sem isto, o cabeçalho é o de sempre. */
  authEnabled?: boolean;
};

export const ACCOUNT_NAME_MAX = 20;

/** O nome cortado em 20 caracteres (pelos caracteres que se veem, não pelos pedaços do UTF-16). */
export function shortName(name: string): string {
  const letters = Array.from(name.trim());
  return letters.length <= ACCOUNT_NAME_MAX
    ? letters.join("")
    : letters.slice(0, ACCOUNT_NAME_MAX - 1).join("") + "…";
}

/** Cabeçalho fixo: a marca à esquerda e, à direita, o que a página quiser (um selo, por exemplo) e a conta. */
export function AppHeader({
  t,
  wide,
  account,
  authEnabled,
  children,
}: HeaderAccount & {
  t: Translate;
  wide?: boolean;
  children?: React.ReactNode;
}) {
  const end = account ? (
    <Link className="btn btn--ghost btn--sm app-header__account" href="/conta">
      {shortName(account.displayName) || t("auth.account")}
    </Link>
  ) : authEnabled ? (
    <SignInLink label={t("auth.signIn")} />
  ) : null;

  return (
    <header className={`app-header${wide ? " app-header--wide" : ""}`}>
      <div className="app-header__inner">
        <Link className="brand" href="/">
          <span className="brand__mark" aria-hidden="true"></span>
          {t("app.brand")}
        </Link>
        {end ? (
          <div className="app-header__end">
            {children}
            {end}
          </div>
        ) : (
          children
        )}
      </div>
    </header>
  );
}
