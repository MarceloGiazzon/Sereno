import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { currentAccount, currentUser } from "@/app/_lib/session";
import { ClaimScreen } from "@/components/invite/ClaimScreen";
import { claimLabels } from "@/components/invite/labels";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { MessageScreen, type MessageAction } from "@/components/listener/MessageScreen";
import { stackGap } from "@/components/shared/css";
import { createT, getLocale } from "@/i18n";
import { readAllClaimTokens } from "@/server/http/respond";
import { inspectInvite } from "@/server/services/invites";

// Depende dos cookies (a sessão e os convites deste aparelho) e do banco: nada daqui pode ser guardado pronto.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

/** Nunca o título da playlist: o robô da prévia não leva cookie, e um convite encaminhado não deve mostrá-lo (7.1, item 5). */
export async function generateMetadata(): Promise<Metadata> {
  const t = createT(getLocale(await headers()));
  return {
    title: t("invite.metaTitle"),
    robots: { index: false, follow: false },
  };
}

/**
 * `/c/<código>` (12 · 8.8): a página de um convite. **Só lê** (D9): o convite é gasto pelo botão **Abrir**, que faz um
 * `POST`; um robô de prévia que abre esta página não muda nada. Mostra o título e o nome de quem criou (é o convite), nunca
 * uma faixa. Um convite que já é desta conta ou deste aparelho leva direto à playlist.
 */
export default async function InvitePage({ params }: Props) {
  const { code } = await params;
  const requestHeaders = await headers();
  const user = await currentUser();
  const page = await inspectInvite(code, {
    userId: user?.id ?? null,
    claimTokens: readAllClaimTokens(requestHeaders),
  });
  if (page.kind === "mine") redirect(`/p/${page.slug}`);

  const t = createT(getLocale(requestHeaders));
  const header = await currentAccount();

  if (page.kind === "pending") {
    return (
      <>
        <AppHeader t={t} {...header} />
        <main className="page stack" style={stackGap(6)}>
          <ClaimScreen
            code={code}
            title={page.title}
            from={page.from}
            accountName={user ? user.displayName : null}
            authEnabled={header.authEnabled}
            labels={claimLabels(t)}
          />
        </main>
        <AppFooter t={t} />
      </>
    );
  }

  if (page.kind === "not-published") {
    return <MessageScreen t={t} title={t("invite.notPublished")} {...header} />;
  }
  if (page.kind === "used") {
    // “Entrar” só para quem não entrou: com a conta que abriu o convite, ele passa a valer em qualquer aparelho.
    const actions: MessageAction[] =
      !header.account && header.authEnabled
        ? [{ label: t("auth.signIn"), href: `/entrar?next=${encodeURIComponent(`/c/${code}`)}` }]
        : [];
    return (
      <MessageScreen
        t={t}
        title={t("invite.used")}
        hint={t("invite.usedHint")}
        actions={actions}
        {...header}
      />
    );
  }
  return <MessageScreen t={t} title={t("invite.invalid")} {...header} />;
}
