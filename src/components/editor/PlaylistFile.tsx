"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";
import { editPath, rememberPlaylist } from "./myPlaylistsStore";

/** O endereço do arquivo da playlist (T72). O token já viaja assim nas outras rotas do editor. */
export const exportUrl = (token: string) => `/api/edit/${encodeURIComponent(token)}/export`;

/**
 * "Baixar uma cópia" e "Duplicar", antes de apagar. A cópia baixada é um JSON com tudo o que quem
 * cria escreveu, no formato do `pnpm seed:json` (T72); duplicar cria um rascunho novo com o mesmo
 * conteúdo e leva até ele (T73). Os dois esperam o que ainda está indo para o servidor, para não
 * sair sem a última mudança. A playlist removida pela moderação só se baixa: o servidor recusa a cópia.
 */
export function PlaylistFile() {
  const { t, token, queue, api, readOnly } = useEditor();
  const router = useRouter();
  const [busy, setBusy] = useState<"export" | "duplicate" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Depois das playlists grátis, duplicar pede o código da instância (T144): o campo só aparece quando o servidor pede.
  const [askInvite, setAskInvite] = useState(false);
  const [code, setCode] = useState("");

  async function download() {
    setBusy("export");
    try {
      await queue.drain();
      const link = document.createElement("a");
      link.href = exportUrl(token);
      link.rel = "noreferrer";
      link.click();
    } finally {
      setBusy(null);
    }
  }

  async function duplicate() {
    setBusy("duplicate");
    setError(null);
    await queue.drain();
    const result = await api.duplicate(askInvite ? code.trim() : undefined);
    if (!result.ok) {
      if (result.code === "INVITE_REQUIRED") {
        // Primeira vez: só mostra o campo com a explicação. Com o campo já à vista, o código não conferiu.
        setError(askInvite ? t("nova.errorInvite") : null);
        setAskInvite(true);
      } else {
        setError(errorMessage(result, t));
      }
      setBusy(null);
      return;
    }
    // O link da cópia só existe nesta resposta: entra em "Minhas playlists" antes de sair daqui.
    const editUrl = editPath(result.token);
    rememberPlaylist({
      title: "",
      slug: "",
      editUrl,
      published: false,
      updatedAt: new Date().toISOString(),
    });
    router.push(editUrl); // fica ocupado: um segundo clique criaria outra cópia
  }

  return (
    <section className="stack" style={stackGap(3)} aria-label={t("editor.fileSection")}>
      <div className="cluster">
        <BusyButton
          className="btn btn--sm"
          type="button"
          onClick={() => void download()}
          disabled={busy !== null && busy !== "export"}
          busy={busy === "export"}
          busyLabel={t("editor.exporting")}
        >
          {t("editor.export")}
        </BusyButton>
        <p className="text-xs subtle">{t("editor.exportHint")}</p>
      </div>
      {readOnly ? null : (
        <div className="cluster">
          <BusyButton
            className="btn btn--sm"
            type="button"
            onClick={() => void duplicate()}
            disabled={busy !== null && busy !== "duplicate"}
            busy={busy === "duplicate"}
            busyLabel={t("editor.duplicating")}
          >
            {t("editor.duplicate")}
          </BusyButton>
          <p className="text-xs subtle">{t("editor.duplicateHint")}</p>
        </div>
      )}
      {!readOnly && askInvite ? (
        <div className="field">
          <label className="field__label" htmlFor="duplicate-invite">
            {t("nova.invite")}
          </label>
          <input
            className="input"
            id="duplicate-invite"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="duplicate-invite-hint"
          />
          <p className="field__hint" id="duplicate-invite-hint">
            {t("nova.inviteHint")}
          </p>
        </div>
      ) : null}
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
