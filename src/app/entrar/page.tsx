import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/app/_lib/session";
import { AuthPage } from "@/components/account/AuthPage";
import { LoginForm } from "@/components/account/LoginForm";
import { ProviderButtons } from "@/components/account/ProviderButtons";
import { loginLabels } from "@/components/account/labels";
import { firstParam, loginNotice, withNext } from "@/components/account/notices";
import { safeNextPath } from "@/core/auth";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";

// Depende do cookie da sessão e do ambiente (quais formas de entrar existem): nada daqui pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("auth.login.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/entrar`: entrar com e-mail e senha (e, nas T121 e T122, com Google ou Facebook). Sem nenhuma forma de entrar
 * configurada a instância não tem contas: 404. Quem já entrou segue direto para o `next`.
 */
export default async function LoginPage({ searchParams }: Props) {
  const methods = authMethods();
  if (!methods.any) notFound();

  const params = await searchParams;
  const next = safeNextPath(firstParam(params.next));
  if (await currentUser()) redirect(next);

  const t = createT(getLocale(await headers()));
  const notice = loginNotice(firstParam(params.erro), firstParam(params.provedor), t);
  const providers = (["google", "facebook"] as const).filter((id) => methods[id]);

  return (
    <AuthPage t={t} title={t("auth.login.title")} lead={t("auth.login.lead")}>
      {providers.length > 0 ? (
        <>
          {/* Sem o formulário de e-mail e senha, o aviso de uma volta que falhou fica aqui. */}
          {!methods.password && notice ? <p role="alert">{notice}</p> : null}
          <ProviderButtons
            providers={[...providers]}
            next={next}
            labels={{
              google: t("auth.continueWith", { provider: t("auth.provider.google") }),
              facebook: t("auth.continueWith", { provider: t("auth.provider.facebook") }),
            }}
          />
          {methods.password ? <p className="muted">{t("auth.or")}</p> : null}
        </>
      ) : null}
      {methods.password ? (
        <LoginForm
          labels={loginLabels(t)}
          next={next}
          links={{ forgot: "/esqueci-senha", create: withNext("/criar-conta", next) }}
          notice={notice}
        />
      ) : null}
    </AuthPage>
  );
}
