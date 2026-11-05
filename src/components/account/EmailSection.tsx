"use client";

import { useRef, useState, type FormEvent } from "react";
import { normalizeEmail } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText, resendVerification } from "./auth-api";
import { FormMessage, TextField, focusFirstInvalid } from "./fields";
import type { AccountLabels } from "./labels";
import { addEmail, type AccountView } from "./me-api";

/**
 * O e-mail da conta: quando tem, mostra se está confirmado (e oferece reenviar o link); quando não tem (a conta do
 * Facebook), deixa pôr um, que nasce não confirmado. Pôr e reenviar exigem o e-mail ligado na instância.
 */
export function EmailSection({
  view,
  labels,
  onSignedOut,
}: {
  view: AccountView;
  labels: AccountLabels;
  onSignedOut: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"add" | "resend" | null>(null);
  const t = labels.email;

  async function add(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    const normalized = normalizeEmail(email);
    if (normalized === null) {
      setError(labels.errors.email);
      return focusFirstInvalid(formRef.current);
    }
    setError(undefined);
    setBusy("add");
    const result = await addEmail(normalized);
    setBusy(null);
    if (result.ok) setMessage({ kind: "ok", text: t.sent.replace("{email}", normalized) });
    else if (result.status === 401) onSignedOut();
    else setMessage({ kind: "error", text: errorText(result, labels.errors) });
  }

  async function resend() {
    if (busy || !view.email) return;
    setMessage(null);
    setBusy("resend");
    const result = await resendVerification(view.email);
    setBusy(null);
    if (result.ok) setMessage({ kind: "ok", text: t.resent });
    else setMessage({ kind: "error", text: errorText(result, labels.errors) });
  }

  return (
    <div className="stack" style={stackGap(3)}>
      <div className="field">
        <span className="field__label">{t.label}</span>
        {view.email ? (
          <p>
            <span className="text-word-break">{view.email}</span>{" "}
            <span className="badge" data-state={view.emailVerified ? "ok" : "warn"}>
              {view.emailVerified ? t.verified : t.unverified}
            </span>
          </p>
        ) : (
          <p className="muted">{t.none}</p>
        )}
      </div>

      {view.email && !view.emailVerified && view.available.password ? (
        <BusyButton
          className="btn"
          type="button"
          busy={busy === "resend"}
          busyLabel={t.resending}
          onClick={() => void resend()}
        >
          {t.resend}
        </BusyButton>
      ) : null}

      {!view.email && view.available.password ? (
        <form
          className="stack"
          style={stackGap(3)}
          onSubmit={add}
          noValidate
          ref={formRef}
          aria-busy={busy === "add" || undefined}
        >
          <TextField
            id="account-add-email"
            label={t.label}
            type="email"
            value={email}
            onChange={setEmail}
            autoComplete="email"
            inputMode="email"
            maxLength={254}
            hint={t.addHint}
            error={error}
          />
          <BusyButton className="btn" type="submit" busy={busy === "add"} busyLabel={t.adding}>
            {t.addSubmit}
          </BusyButton>
        </form>
      ) : null}

      {!view.email && !view.available.password ? <p className="muted">{t.addHint}</p> : null}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </div>
  );
}
