import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { createT, getLocale } from "@/i18n";
import { getNow } from "@/server/clock";
import { checkAdminToken } from "@/server/security/admin";
import { getAdminNotices, getAdminView } from "@/server/services/reports";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Moderação",
  robots: { index: false, follow: false },
};

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * A moderação: `/admin?token=<ADMIN_TOKEN>`. Sem `ADMIN_TOKEN` na instância, ou com um token que
 * falta ou não confere, a resposta é a mesma 404 de qualquer endereço que não existe.
 */
export default async function AdminPage({ searchParams }: Props) {
  const { token } = await searchParams;
  if (typeof token !== "string" || !checkAdminToken(token)) notFound();

  const requestHeaders = await headers();
  const locale = getLocale(requestHeaders);
  const [view, notices] = await Promise.all([
    getAdminView(),
    getAdminNotices(getNow(requestHeaders)),
  ]);
  return (
    <AdminScreen view={view} notices={notices} token={token} t={createT(locale)} locale={locale} />
  );
}
