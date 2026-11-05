"use client";

import Link from "next/link";
import { useState } from "react";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText } from "./auth-api";
import { DeleteAccount } from "./DeleteAccount";
import { EmailSection } from "./EmailSection";
import { FormMessage } from "./fields";
import type { AccountLabels } from "./labels";
import { AttachLocal } from "./AttachLocal";
import {
  listMyPlaylists,
  logout,
  logoutAll,
  ownedOf,
  receivedOf,
  type AccountView,
  type OwnedItem,
  type ReceivedItem,
} from "./me-api";
import { MethodsSection } from "./MethodsSection";
import { navigate } from "./navigate";
import { ReceivedList } from "../invite/ReceivedList";
import { OwnedList } from "./OwnedList";
import { ProfileSection } from "./ProfileSection";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="card stack" style={stackGap(4)} aria-labelledby={id}>
      <h2 className="section-title" id={id}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A tela Conta (12 · seção 10): **Minhas playlists** (as da conta, “Nova playlist” e “Trazer do aparelho”) e **Recebidas**
 * (por enquanto só um “Em breve”; entra na T130) e os dados da conta: nome, língua dos e-mails, e-mail, formas de
 * entrar, sair e apagar. Recebe a `AccountView` e a lista `OwnedItem` (só o que a lista mostra).
 */
export function AccountScreen({
  initial,
  initialOwned,
  initialReceived,
  labels,
  notice,
}: {
  initial: AccountView;
  initialOwned: OwnedItem[];
  initialReceived: ReceivedItem[];
  labels: AccountLabels;
  /** O motivo de ter voltado de um “Ligar” que não deu certo (`?erro=`), já traduzido. */
  notice: string | null;
}) {
  const [view, setView] = useState(initial);
  const [owned, setOwned] = useState(initialOwned);
  const [received, setReceived] = useState(initialReceived);
  const [busy, setBusy] = useState<"out" | "all" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // A sessão acabou (outra aba saiu, ou venceu): volta a Entrar e depois a esta tela.
  const signedOut = () => navigate(`/entrar?next=${encodeURIComponent("/conta")}`);

  /**
   * Depois de trazer playlists ou convites do aparelho: as duas listas da conta de novo, e o número da pergunta de
   * apagar a conta.
   */
  async function refreshLists() {
    const result = await listMyPlaylists();
    const list = ownedOf(result);
    if (list) {
      setOwned(list);
      setView((current) => ({ ...current, ownedPlaylists: list.length }));
    }
    const got = receivedOf(result);
    if (got) setReceived(got);
  }

  async function leave(all: boolean) {
    if (busy) return;
    setBusy(all ? "all" : "out");
    setError(null);
    const result = await (all ? logoutAll() : logout());
    if (result.ok) {
      navigate(all ? "/entrar" : "/"); // fica ocupado até a página trocar
      return;
    }
    setBusy(null);
    setError(errorText(result, labels.errors));
  }

  return (
    <>
      {notice ? <FormMessage kind="error">{notice}</FormMessage> : null}

      <Section id="account-mine" title={labels.mine}>
        {owned.length > 0 ? (
          <OwnedList items={owned} labels={labels.owned} />
        ) : (
          <p className="muted">{labels.mineEmpty}</p>
        )}
        <AttachLocal
          ownedSlugs={owned.map((item) => item.slug)}
          labels={labels}
          onAttached={() => void refreshLists()}
          onSignedOut={signedOut}
        />
        <div>
          <Link className="btn btn--primary" href="/nova">
            {labels.mineNew}
          </Link>
        </div>
      </Section>

      <Section id="account-received" title={labels.received}>
        {received.length > 0 ? (
          <ReceivedList
            rows={received.map((item) => ({
              slug: item.slug,
              title: item.title,
              from: item.creatorName,
              paused: item.status === "paused",
            }))}
            labels={labels.receivedList}
          />
        ) : (
          <p className="muted">{labels.receivedEmpty}</p>
        )}
      </Section>

      <Section id="account-data" title={labels.data}>
        <ProfileSection view={view} onView={setView} labels={labels} onSignedOut={signedOut} />
        <EmailSection view={view} labels={labels} onSignedOut={signedOut} />
      </Section>

      <Section id="account-methods" title={labels.methods.title}>
        <MethodsSection view={view} onView={setView} labels={labels} onSignedOut={signedOut} />
      </Section>

      <Section id="account-session" title={labels.session.title}>
        <div className="stack" style={stackGap(3)}>
          <BusyButton
            className="btn btn--block"
            type="button"
            busy={busy === "out"}
            busyLabel={labels.session.signingOut}
            disabled={busy === "all"}
            onClick={() => void leave(false)}
          >
            {labels.session.signOut}
          </BusyButton>
          <div className="stack" style={stackGap(2)}>
            <BusyButton
              className="btn btn--block"
              type="button"
              busy={busy === "all"}
              busyLabel={labels.session.signingOut}
              disabled={busy === "out"}
              onClick={() => void leave(true)}
            >
              {labels.session.signOutAll}
            </BusyButton>
            <p className="field__hint">{labels.session.signOutAllHint}</p>
          </div>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        </div>
      </Section>

      <DeleteAccount view={view} labels={labels} onSignedOut={signedOut} />
    </>
  );
}
