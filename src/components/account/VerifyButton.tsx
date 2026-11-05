"use client";

import Link from "next/link";
import { useState } from "react";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { destination, errorText, verifyEmail } from "./auth-api";
import { FormMessage } from "./fields";
import type { VerifyLabels } from "./labels";

/**
 * O botão da página do link de verificação (D10): abrir o link não gasta o token, só este toque. Isso impede que
 * o robô de prévia do WhatsApp ou um antivírus de e-mail confirme (e abra a sessão) no lugar da pessoa.
 */
export function VerifyButton({
  labels,
  token,
  next,
  loginHref,
}: {
  labels: VerifyLabels;
  token: string;
  next: string | undefined;
  loginHref: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; invalid: boolean } | null>(null);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await verifyEmail({ token, ...(next ? { next } : {}) });
    if (result.ok) {
      window.location.assign(destination(result)); // fica ocupado até a página trocar
      return;
    }
    setBusy(false);
    const invalid = result.code === "TOKEN_INVALID";
    setError({ text: invalid ? labels.invalid : errorText(result, labels.errors), invalid });
  }

  return (
    <div className="stack" style={stackGap(4)}>
      <BusyButton
        className="btn btn--primary btn--block"
        type="button"
        busy={busy}
        busyLabel={labels.submitting}
        onClick={() => void confirm()}
      >
        {labels.submit}
      </BusyButton>
      {error ? (
        <div className="stack" style={stackGap(2)}>
          <FormMessage kind="error">{error.text}</FormMessage>
          {error.invalid ? (
            <>
              <p className="muted">{labels.invalidHint}</p>
              <Link className="btn btn--block" href={loginHref}>
                {labels.toLogin}
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
