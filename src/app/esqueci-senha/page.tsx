import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AuthPage } from "@/components/account/AuthPage";
import { ForgotForm } from "@/components/account/ForgotForm";
import { forgotLabels } from "@/components/account/labels";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("auth.forgot.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/** `/esqueci-senha`: só existe com o e-mail e senha ligado. */
export default async function ForgotPage() {
  if (!authMethods().password) notFound();
  const t = createT(getLocale(await headers()));
  return (
    <AuthPage t={t} title={t("auth.forgot.title")} lead={t("auth.forgot.lead")}>
      <ForgotForm labels={forgotLabels(t)} loginHref="/entrar" />
    </AuthPage>
  );
}
