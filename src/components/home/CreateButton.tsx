"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { editPath, rememberPlaylist } from "../editor/myPlaylistsStore";
import { stackGap } from "../shared/css";
import { createDraft } from "./create-draft";

export type CreateLabels = {
  start: string;
  starting: string;
  invite: string;
  inviteHint: string;
  errors: { invite: string; limit: string; failed: string };
};

function browserTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cria o rascunho e leva ao editor. Com convite exigido pela instância, pede o código antes. O link de
 * edição só existe nesta resposta, então ele já entra em "Minhas playlists" antes de sair da página.
 */
export function CreateButton({
  inviteRequired,
  labels,
}: {
  inviteRequired: boolean;
  labels: CreateLabels;
}) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await createDraft({
      inviteCode: inviteRequired ? code.trim() : undefined,
      timezone: browserTimezone(),
    });
    if (result.kind === "created") {
      const editUrl = editPath(result.token);
      rememberPlaylist({
        title: "",
        slug: "",
        editUrl,
        published: false,
        updatedAt: new Date().toISOString(),
      });
      router.replace(editUrl); // fica ocupado: um segundo clique criaria outro rascunho
      return;
    }
    setError(labels.errors[result.kind]);
    setBusy(false);
  }

  return (
    <form className="stack" style={stackGap(4)} onSubmit={submit}>
      {inviteRequired ? (
        <div className="field">
          <label className="field__label" htmlFor="invite-code">
            {labels.invite}
          </label>
          <input
            className="input"
            id="invite-code"
            name="invite"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-describedby="invite-hint"
          />
          <p className="field__hint" id="invite-hint">
            {labels.inviteHint}
          </p>
        </div>
      ) : null}
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>
        {busy ? labels.starting : labels.start}
      </button>
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
