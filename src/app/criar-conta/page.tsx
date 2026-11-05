import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/app/_lib/session";
import { AuthPage } from "@/components/account/AuthPage";
import { SignupForm } from "@/components/account/SignupForm";
import { signupLabels } from "@/components/account/labels";
import { firstParam, withNext } from "@/components/account/notices";
import { safeNextPath } from "@/core/auth";
import { createT, getLocale } from "@/i18n";
import { authMethods } from "@/server/auth/config";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: `${t("auth.signup.title")} · ${t("app.name")}`,
    robots: { index: false, follow: false },
  };
}

/** `/criar-conta`: só existe com o e-mail e senha ligado (SMTP); senão 404. */
export default async function SignupPage({ searchParams }: Props) {
  if (!authMethods().password) notFound();

  const next = safeNextPath(firstParam((await searchParams).next));
  if (await currentUser()) redirect(next);

  const t = createT(getLocale(await headers()));
  return (
    <AuthPage t={t} title={t("auth.signup.title")} lead={t("auth.signup.lead")}>
      <SignupForm
        labels={signupLabels(t)}
        next={next === "/conta" ? undefined : next}
        loginHref={withNext("/entrar", next)}
      />
    </AuthPage>
  );
}
