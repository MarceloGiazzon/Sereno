"use client";

import Link from "next/link";
import { useState } from "react";
import { navigate } from "../account/navigate";
import { InAppNotice } from "../listener/InAppNotice";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { claimInvite, claimOutcome } from "./invite-api";
import type { ClaimLabels } from "./labels";
import { addReceived } from "./receivedStore";

/**
 * O convite ainda não aberto (12 · 8.8): quem enviou, o título, a frase de que abre para uma pessoa só e os botões. O
 * convite só é gasto ao tocar em **Abrir** (`POST`): abrir esta página, por uma pessoa ou por um robô de prévia, não gasta
 * nada. Sem conta e com como entrar: “Abrir neste aparelho” ou “Entrar e abrir”.
 */
export function ClaimScreen({
  code,
  title,
  from,
  accountName,
  authEnabled,
  labels,
}: {
  code: string;
  title: string;
  /** O nome que quem criou deu a si mesmo, se deu. */
  from: string | null;
  /** O nome da conta de quem olha, se há sessão. */
  accountName: string | null;
  /** A instância tem como entrar. */
  authEnabled: boolean;
  labels: ClaimLabels;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function claim() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const outcome = claimOutcome(await claimInvite(code));
    if (outcome.kind === "opened") {
      // Sem conta, o token também vai para a lista deste aparelho (o cookie é o registro principal).
      if (outcome.claimToken) {
        addReceived({
          slug: outcome.slug,
          title,
          claimToken: outcome.claimToken,
          claimedAt: new Date().toISOString(),
        });
      }
      navigate(`/p/${outcome.slug}`); // fica ocupado até a página trocar
      return;
    }
    if (outcome.kind === "reload") {
      navigate(`/c/${encodeURIComponent(code)}`);
      return;
    }
    setBusy(false);
    setError(outcome.kind === "limit" ? labels.errorLimit : labels.errorGeneric);
  }

  const signIn = `/entrar?next=${encodeURIComponent(`/c/${code}`)}`;
  const offerAccount = !accountName && authEnabled;

  return (
    <section className="stack" style={stackGap(4)} aria-labelledby="invite-title">
      <h1 className="display" id="invite-title">
        <strong>{from ?? labels.someone}</strong> {labels.sentMid} <strong>{title}</strong>.
      </h1>
      <p className="muted">{labels.oneOnly}</p>
      {accountName ? (
        <p className="muted">{labels.asYou.replace("{name}", () => accountName)}</p>
      ) : null}
      {/* Dentro do WhatsApp ou do Instagram o convite ficaria ligado ao navegador de lá: avisa antes dos botões. */}
      <InAppNotice text={labels.inApp} />
      <div className="stack" style={stackGap(3)}>
        <BusyButton
          className="btn btn--primary btn--block"
          type="button"
          busy={busy}
          busyLabel={labels.opening}
          onClick={() => void claim()}
        >
          {offerAccount ? labels.openHere : labels.open}
        </BusyButton>
        {offerAccount ? (
          <Link className="btn btn--block" href={signIn} prefetch={false}>
            {labels.signInOpen}
          </Link>
        ) : null}
        {error ? (
          <p className="field-result" data-state="error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      {offerAccount ? <p className="field__hint">{labels.withAccount}</p> : null}
    </section>
  );
}
