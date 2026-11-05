import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuthPage } from "@/components/account/AuthPage";
import { ResetForm } from "@/components/account/ResetForm";
import { resetLabels } from "@/components/account/labels";
import { firstParam } from "@/components/account/notices";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";
import { isToken } from "@/server/security/tokens";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("auth.reset.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/**
 * `/redefinir-senha?token=…`: a senha nova, duas vezes. Como na verificação, abrir o link não gasta o token: só o
 * envio do formulário.
 */
export default async function ResetPage({ searchParams }: Props) {
  if (!authMethods().password) notFound();

  const token = firstParam((await searchParams).token);
  const t = createT(getLocale(await headers()));
  const labels = resetLabels(t);
  const valid = token !== undefined && isToken(token);

  return (
    <AuthPage t={t} title={t("auth.reset.title")} lead={valid ? t("auth.reset.lead") : undefined}>
      {valid ? (
        <ResetForm labels={labels} token={token} forgotHref="/esqueci-senha" />
      ) : (
        <div className="stack" style={stackGap(3)}>
          <p role="alert">{labels.invalid}</p>
          <p className="muted">{labels.invalidHint}</p>
          <Link className="btn btn--block" href="/esqueci-senha">
            {labels.toForgot}
          </Link>
        </div>
      )}
    </AuthPage>
  );
}
