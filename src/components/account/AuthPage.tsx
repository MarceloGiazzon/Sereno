import type { TFunction } from "@/i18n";
import { AppFooter } from "../layout/AppFooter";
import { AppHeader } from "../layout/AppHeader";
import { stackGap } from "../shared/css";

/** A moldura das telas de entrar, criar conta, verificar e nova senha: cabeçalho, um título e o rodapé. */
export function AuthPage({
  t,
  title,
  lead,
  children,
}: {
  t: TFunction;
  title: string;
  lead?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <AppHeader t={t} />
      <main className="page stack" style={stackGap(6)}>
        <section className="stack" style={stackGap(3)} aria-labelledby="auth-title">
          <h1 className="display" id="auth-title">
            {title}
          </h1>
          {lead ? <p className="muted">{lead}</p> : null}
        </section>
        {children}
      </main>
      <AppFooter t={t} />
    </>
  );
}
