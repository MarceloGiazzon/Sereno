"use client";

import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { editPath, rememberPlaylist } from "../editor/myPlaylistsStore";
import { stackGap } from "../shared/css";
import { createDraft, importDraft } from "./create-draft";
import { BusyButton } from "../shared/BusyButton";

export type CreateLabels = {
  start: string;
  starting: string;
  invite: string;
  inviteHint: string;
  import: string;
  importHint: string;
  importing: string;
  /** Antes da lista dos lugares do problema, quando o servidor recusa o arquivo. */
  fieldsLead: string;
  errors: { invite: string; limit: string; failed: string; unreadable: string; tooBig: string };
};

function browserTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Cria o rascunho (vazio, ou a partir do arquivo de "Baixar uma cópia") e leva ao editor. Com convite
 * exigido pela instância, pede o código antes; ele vale para os dois. O link de edição só existe
 * nesta resposta, então ele já entra em "Minhas playlists" antes de sair da página.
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
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<string[]>([]);
  // O limite grátis pode acabar com a página aberta: a recusa do servidor faz o campo aparecer.
  const [askInvite, setAskInvite] = useState(inviteRequired);
  const inviteCode = askInvite ? code.trim() : undefined;

  function open(token: string) {
    const editUrl = editPath(token);
    rememberPlaylist({
      title: "",
      slug: "",
      editUrl,
      published: false,
      updatedAt: new Date().toISOString(),
    });
    router.replace(editUrl); // fica ocupado: um segundo clique criaria outro rascunho
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy("create");
    setError(null);
    setFields([]);
    const result = await createDraft({ inviteCode, timezone: browserTimezone() });
    if (result.kind === "created") return open(result.token);
    if (result.kind === "invite") setAskInvite(true);
    setError(labels.errors[result.kind]);
    setBusy(null);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const chosen = input.files?.[0];
    input.value = ""; // escolher o mesmo arquivo de novo (depois de corrigi-lo) dispara de novo
    if (!chosen || busy) return;
    setBusy("import");
    setError(null);
    setFields([]);
    let text = "";
    try {
      text = await chosen.text();
    } catch {
      // arquivo que sumiu ou não se lê: vira "unreadable" abaixo
    }
    const result = await importDraft({ inviteCode, text });
    if (result.kind === "created") return open(result.token);
    if (result.kind === "invalid") {
      setError(result.message);
      setFields(result.fields);
    } else {
      if (result.kind === "invite") setAskInvite(true);
      setError(labels.errors[result.kind]);
    }
    setBusy(null);
  }

  return (
    <form className="stack" style={stackGap(4)} onSubmit={submit}>
      {askInvite ? (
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
      <BusyButton
        className="btn btn--primary btn--block"
        type="submit"
        disabled={busy === "import"}
        busy={busy === "create"}
        busyLabel={labels.starting}
      >
        {labels.start}
      </BusyButton>
      <div className="stack" style={stackGap(2)}>
        <input
          className="visually-hidden file-pick"
          id="import-file"
          type="file"
          accept=".json,application/json"
          onChange={(event) => void importFile(event)}
          disabled={busy !== null}
          aria-describedby="import-hint"
        />
        <label className="btn btn--block" htmlFor="import-file">
          {busy === "import" ? labels.importing : labels.import}
        </label>
        <p className="field__hint" id="import-hint">
          {labels.importHint}
        </p>
      </div>
      {error ? (
        <div className="field-result" data-state="error" role="alert">
          <p>{error}</p>
          {fields.length > 0 ? (
            <>
              <p>{labels.fieldsLead}</p>
              <ul>
                {fields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
