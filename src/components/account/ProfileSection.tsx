"use client";

import { useRef, useState, type FormEvent } from "react";
import { MAX_DISPLAY_NAME } from "@/core/auth";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText } from "./auth-api";
import { FormMessage, TextField, focusFirstInvalid } from "./fields";
import type { AccountLabels } from "./labels";
import { saveProfile, viewOf, type AccountView } from "./me-api";

/** O nome de cada língua, na própria língua (como o seletor do rodapé): quem a procura a reconhece assim. */
const LOCALE_NAMES = [
  { locale: "pt-BR", name: "Português" },
  { locale: "es", name: "Español" },
  { locale: "en", name: "English" },
] as const;

/** O nome da conta e a língua dos e-mails. */
export function ProfileSection({
  view,
  onView,
  labels,
  onSignedOut,
}: {
  view: AccountView;
  onView: (view: AccountView) => void;
  labels: AccountLabels;
  /** Uma resposta 401: a sessão acabou. */
  onSignedOut: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(view.displayName);
  const [error, setError] = useState<string | undefined>();
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"name" | "locale" | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setMessage(null);
    const trimmed = name.trim();
    if (trimmed === "" || Array.from(trimmed).length > MAX_DISPLAY_NAME) {
      setError(labels.errors.name);
      return focusFirstInvalid(formRef.current);
    }
    setError(undefined);
    setBusy("name");
    const result = await saveProfile({ displayName: trimmed });
    setBusy(null);
    const next = viewOf(result);
    if (next) {
      onView(next);
      setName(next.displayName);
      setMessage({ kind: "ok", text: labels.profile.nameSaved });
    } else if (!result.ok && result.status === 401) {
      onSignedOut();
    } else if (!result.ok) {
      setMessage({ kind: "error", text: errorText(result, labels.errors) });
    }
  }

  async function chooseLocale(locale: "pt-BR" | "es" | "en") {
    if (busy || locale === view.locale) return;
    setMessage(null);
    setBusy("locale");
    const result = await saveProfile({ locale });
    setBusy(null);
    const next = viewOf(result);
    if (next) {
      onView(next);
      setMessage({ kind: "ok", text: labels.profile.localeSaved });
    } else if (!result.ok && result.status === 401) {
      onSignedOut();
    } else if (!result.ok) {
      setMessage({ kind: "error", text: errorText(result, labels.errors) });
    }
  }

  return (
    <div className="stack" style={stackGap(4)}>
      <form
        className="stack"
        style={stackGap(3)}
        onSubmit={submit}
        noValidate
        ref={formRef}
        aria-busy={busy === "name" || undefined}
      >
        <TextField
          id="account-name"
          label={labels.profile.name}
          value={name}
          onChange={setName}
          autoComplete="name"
          maxLength={MAX_DISPLAY_NAME}
          error={error}
        />
        <BusyButton
          className="btn"
          type="submit"
          busy={busy === "name"}
          busyLabel={labels.profile.saving}
        >
          {labels.profile.nameSave}
        </BusyButton>
      </form>

      <div className="field">
        <label className="field__label" htmlFor="account-locale">
          {labels.profile.locale}
        </label>
        <select
          className="select"
          id="account-locale"
          value={view.locale}
          aria-describedby="account-locale-hint"
          onChange={(event) => void chooseLocale(event.target.value as "pt-BR" | "es" | "en")}
        >
          {LOCALE_NAMES.map(({ locale, name: label }) => (
            <option key={locale} value={locale} lang={locale}>
              {label}
            </option>
          ))}
        </select>
        <p className="field__hint" id="account-locale-hint">
          {labels.profile.localeHint}
        </p>
      </div>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </div>
  );
}
