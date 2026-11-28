import { headers } from "next/headers";
import { currentAccount } from "@/app/_lib/session";
import { AppFooter } from "@/components/layout/AppFooter";
import { AppHeader } from "@/components/layout/AppHeader";
import { stackGap } from "@/components/shared/css";
import { CreateButton } from "@/components/home/CreateButton";
import { createT, getLocale } from "@/i18n";
import { creatorInviteNeeded } from "@/server/services/editor";

// O convite vale como está a cada pedido (o ambiente e quantas playlists já existem), não como estava no build.
export const dynamic = "force-dynamic";

/** `/nova`: cria o rascunho e leva ao editor. Ao navegador só vai se o convite é exigido, nunca o código. */
export default async function NewPlaylist() {
  const t = createT(getLocale(await headers()));
  const inviteRequired = await creatorInviteNeeded();
  const header = await currentAccount();

  return (
    <>
      <AppHeader t={t} {...header} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="nova-title">
          <p className="eyebrow">{t("editor.create")}</p>
          <h1 className="display" id="nova-title">
            {t("nova.title")}
          </h1>
          <p className="muted">{t("nova.body")}</p>
        </section>
        <div>
          <CreateButton
            inviteRequired={inviteRequired}
            labels={{
              start: t("nova.start"),
              starting: t("nova.starting"),
              invite: t("nova.invite"),
              inviteHint: t("nova.inviteHint"),
              import: t("nova.import"),
              importHint: t("nova.importHint"),
              importing: t("nova.importing"),
              fieldsLead: t("nova.errorFields"),
              errors: {
                invite: t("nova.errorInvite"),
                limit: t("nova.errorLimit"),
                failed: t("nova.error"),
                unreadable: t("nova.errorFile"),
                tooBig: t("nova.errorTooBig"),
              },
            }}
          />
        </div>
      </main>
      <AppFooter t={t} />
    </>
  );
}
