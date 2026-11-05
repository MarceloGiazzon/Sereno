import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthPage } from "@/components/account/AuthPage";
import { VerifyButton } from "@/components/account/VerifyButton";
import { verifyLabels } from "@/components/account/labels";
import { firstParam, withNext } from "@/components/account/notices";
import { safeNextPath } from "@/core/auth";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";
import { isToken } from "@/server/security/tokens";
import { stackGap } from "@/components/shared/css";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("auth.verify.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/verificar-email?token=…`: **abrir este link não gasta o token** (D10). A página só mostra o botão, e é o
 * toque nele que confirma. Assim o robô de prévia de um aplicativo de mensagem, ou um antivírus de e-mail, não
 * confirma (nem abre a sessão) no lugar da pessoa.
 */
export default async function VerifyPage({ searchParams }: Props) {
  if (!authMethods().password) notFound();

  const params = await searchParams;
  const token = firstParam(params.token);
  const next = safeNextPath(firstParam(params.next));
  const t = createT(getLocale(await headers()));
  const labels = verifyLabels(t);
  const loginHref = withNext("/entrar", next);

  return (
    <AuthPage
      t={t}
      title={t("auth.verify.title")}
      lead={token && isToken(token) ? t("auth.verify.lead") : undefined}
    >
      {token && isToken(token) ? (
        <VerifyButton
          labels={labels}
          token={token}
          next={next === "/conta" ? undefined : next}
          loginHref={loginHref}
        />
      ) : (
        <div className="stack" style={stackGap(3)}>
          <p role="alert">{labels.invalid}</p>
          <p className="muted">{labels.invalidHint}</p>
          <Link className="btn btn--block" href={loginHref}>
            {labels.toLogin}
          </Link>
        </div>
      )}
    </AuthPage>
  );
}
