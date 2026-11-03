"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { canDelete } from "./delete-playlist";
import { errorMessage } from "./errors";
import { forgetPlaylist } from "./myPlaylistsStore";
import { BusyButton } from "../shared/BusyButton";

/**
 * "Apagar playlist", no fim da tela, antes e depois de publicar. O produto não tem conta: o link de
 * edição é a única forma de a pessoa retirar o que publicou. Pede para digitar o título (um rascunho
 * sem título só pede confirmação) e, apagada, leva à página inicial.
 */
export function DeletePlaylist() {
  const { t, state, queue, api, editUrl } = useEditor();
  const router = useRouter();
  const title = state.view.playlist.title.trim();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function ask() {
    setTyped("");
    setError(null);
    setOpen(true);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    await queue.drain(); // o que ainda estava indo para o servidor não chega depois de a playlist sumir
    const result = await api.deletePlaylist();
    // 404: já foi apagada (em outra aba, por exemplo): o resultado que a pessoa queria.
    if (!result.ok && result.status !== 404) {
      setBusy(false);
      setError(errorMessage(result, t));
      return;
    }
    forgetPlaylist(editUrl);
    router.replace("/");
  }

  return (
    <section className="danger-zone" aria-label={t("editor.deleteSection")}>
      <button className="btn btn--danger btn--sm" type="button" onClick={ask}>
        {t("editor.delete")}
      </button>
      <p className="text-xs subtle">{t("editor.deleteHint")}</p>

      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="delete-title"
        onCancel={(event) => {
          if (busy) event.preventDefault(); // Esc no meio do envio (T103)
        }}
        onClose={() => {
          if (busy) dialog.current?.showModal();
          else setOpen(false);
        }}
      >
        <div className="stack" style={stackGap(3)}>
          <h2 className="section-title" id="delete-title">
            {title === "" ? t("editor.deleteTitleDraft") : t("editor.deleteTitle", { title })}
          </h2>
          <p className="text-s muted">{t("editor.deleteBody")}</p>
          {title === "" ? null : (
            <div className="field">
              <label className="field__label" htmlFor="delete-confirm">
                {t("editor.deleteConfirmLabel", { title })}
              </label>
              <input
                className="input"
                id="delete-confirm"
                type="text"
                value={typed}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                readOnly={busy}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
          )}
          {error ? (
            <p className="field-result" data-state="error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="cluster">
            <button
              className="btn"
              type="button"
              onClick={() => {
                if (!busy) setOpen(false);
              }}
              aria-disabled={busy || undefined}
            >
              {t("editor.cancel")}
            </button>
            <BusyButton
              className="btn btn--danger"
              type="button"
              onClick={() => void confirm()}
              disabled={!canDelete(title, typed)}
              busy={busy}
              busyLabel={t("editor.deleting")}
            >
              {t("editor.deleteAction")}
            </BusyButton>
          </div>
        </div>
      </dialog>
    </section>
  );
}
