import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/app/_lib/session";
import { AccountScreen } from "@/components/account/AccountScreen";
import { accountLabels, accountNotice } from "@/components/account/labels";
import { firstParam } from "@/components/account/notices";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";
import { db } from "@/server/db/client";
import { listOwned, listReceived, readAccountView } from "@/server/services/accounts";

// Depende do cookie da sessão e do banco: nada daqui pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("account.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/conta`: a conta de quem entrou (12 · seção 10). Sem sessão, vai a `/entrar` e volta para cá; se a instância não
 * tem nenhuma forma de entrar, `/entrar` seria 404, então aqui já é 404 (sem o desvio). Só a `AccountView`
 * chega ao navegador: nunca o objeto `User`, o hash da senha, a trava de login nem os ids.
 */
export default async function AccountPage({ searchParams }: Props) {
  const user = await currentUser();
  if (!user) {
    if (!authMethods().any) notFound();
    redirect(`/entrar?next=${encodeURIComponent("/conta")}`);
  }

  const params = await searchParams;
  const t = createT(getLocale(await headers()));
  const [view, owned, received] = await Promise.all([
    readAccountView(db, user),
    listOwned(db, user.id),
    listReceived(db, user.id),
  ]);
  const notice = accountNotice(firstParam(params.erro), firstParam(params.provedor), t);

  return (
    <>
      <AppHeader t={t} account={{ displayName: user.displayName }} authEnabled />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="account-title">
          <h1 className="display" id="account-title">
            {t("account.title")}
          </h1>
        </section>
        <AccountScreen
          initial={view}
          initialOwned={owned}
          initialReceived={received}
          labels={accountLabels(t)}
          notice={notice}
        />
      </main>
      <AppFooter t={t} />
    </>
  );
}
