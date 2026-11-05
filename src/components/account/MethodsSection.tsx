"use client";

import { useRef, useState, type FormEvent } from "react";
import { passwordProblem } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText } from "./auth-api";
import { FormMessage, PasswordField, focusFirstInvalid } from "./fields";
import type { AccountLabels } from "./labels";
import { changePassword, unlinkProvider, viewOf, type AccountView } from "./me-api";

type Provider = "google" | "facebook";
type Errors = { current?: string; password?: string; repeat?: string };

/**
 * As formas de entrar: o Google e o Facebook (ligar e desligar) e a senha (trocar, ou criar numa conta que só entrava
 * pelo Google ou pelo Facebook e já tem e-mail). Desligar a última forma de entrar o servidor recusa, e a mensagem dele
 * (já na língua da pessoa) aparece aqui.
 */
export function MethodsSection({
  view,
  onView,
  labels,
  onSignedOut,
}: {
  view: AccountView;
  onView: (view: AccountView) => void;
  labels: AccountLabels;
  onSignedOut: () => void;
}) {
  const t = labels.methods;
  const formRef = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<Provider | "password" | null>(null);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const linked = (provider: Provider) => view.identities.some((i) => i.provider === provider);
  // Um provedor aparece se a instância o tem, ou se a conta ainda o tem ligado (para poder desligar).
  const providers = (["google", "facebook"] as const).filter((p) => view.available[p] || linked(p));
  const canSetPassword = view.hasPassword || (view.email !== null && view.available.password);

  async function unlink(provider: Provider) {
    if (busy) return;
    setMessage(null);
    setBusy(provider);
    const result = await unlinkProvider(provider);
    setBusy(null);
    const next = viewOf(result);
    if (next) {
      onView(next);
      setMessage({ kind: "ok", text: t.unlinked.replace("{provider}", t.providers[provider]) });
    } else if (!result.ok && result.status === 401) {
      onSignedOut();
    } else if (!result.ok) {
      setMessage({ kind: "error", text: errorText(result, labels.errors) });
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    const found: Errors = {};
    if (view.hasPassword && current === "") found.current = labels.errors.passwordEmpty;
    const problem = passwordProblem(password);
    if (problem === "short") found.password = labels.errors.passwordShort;
    if (problem === "long") found.password = labels.errors.passwordLong;
    if (!found.password && repeat !== password) found.repeat = labels.errors.passwordMismatch;
    setErrors(found);
    if (found.current || found.password || found.repeat) return focusFirstInvalid(formRef.current);

    setBusy("password");
    const result = await changePassword({
      newPassword: password,
      ...(view.hasPassword ? { currentPassword: current } : {}),
    });
    setBusy(null);
    const next = viewOf(result);
    if (next) {
      onView(next);
      setCurrent("");
      setPassword("");
      setRepeat("");
      setMessage({ kind: "ok", text: t.saved });
    } else if (!result.ok && result.status === 401 && result.code === "UNAUTHENTICATED") {
      onSignedOut();
    } else if (!result.ok) {
      setMessage({ kind: "error", text: errorText(result, labels.errors) });
    }
  }

  return (
    <div className="stack" style={stackGap(4)}>
      <ul className="stack" style={{ ...stackGap(3), listStyle: "none", padding: 0, margin: 0 }}>
        <li className="field__row field__row--center">
          <span>
            {t.password}{" "}
            <small className="muted">· {view.hasPassword ? t.passwordSet : t.passwordNone}</small>
          </span>
        </li>
        {providers.map((provider) => (
          <li className="field__row field__row--center" key={provider}>
            <span>
              {t.providers[provider]}{" "}
              <small className="muted">· {linked(provider) ? t.linked : t.notLinked}</small>
            </span>
            {linked(provider) ? (
              <BusyButton
                className="btn btn--sm"
                type="button"
                busy={busy === provider}
                busyLabel={t.unlinking}
                onClick={() => void unlink(provider)}
              >
                {t.unlink}
              </BusyButton>
            ) : (
              <a
                className="btn btn--sm"
                href={`/api/auth/${provider}/start?mode=link&next=${encodeURIComponent("/conta")}`}
              >
                {t.link}
              </a>
            )}
          </li>
        ))}
      </ul>

      {canSetPassword ? (
        <form
          className="stack"
          style={stackGap(3)}
          onSubmit={savePassword}
          noValidate
          ref={formRef}
          aria-busy={busy === "password" || undefined}
          aria-labelledby="account-password-title"
        >
          <h3 className="field__label" id="account-password-title">
            {view.hasPassword ? t.change : t.create}
          </h3>
          {view.hasPassword ? (
            <PasswordField
              id="account-password-current"
              label={t.current}
              labels={t.passwordField}
              value={current}
              onChange={setCurrent}
              autoComplete="current-password"
              maxLength={128}
              error={errors.current}
            />
          ) : null}
          <PasswordField
            id="account-password-new"
            label={t.new}
            labels={t.passwordField}
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            maxLength={128}
            hint={t.hint}
            error={errors.password}
          />
          <PasswordField
            id="account-password-repeat"
            label={t.repeat}
            labels={t.passwordField}
            value={repeat}
            onChange={setRepeat}
            autoComplete="new-password"
            maxLength={128}
            error={errors.repeat}
          />
          <BusyButton className="btn" type="submit" busy={busy === "password"} busyLabel={t.saving}>
            {t.submit}
          </BusyButton>
        </form>
      ) : view.email === null ? (
        <p className="muted">{t.needsEmail}</p>
      ) : null}

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </div>
  );
}
