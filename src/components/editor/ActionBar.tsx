"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons/Icon";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { publishBlocker } from "./editor-state";
import { errorMessage } from "./errors";
import { firstReleaseText } from "./labels";

/**
 * A barra fixa do rodapé. Antes de publicar: "Publicar", que pede confirmação mostrando quando a
 * primeira música chega. Depois: o atalho para a playlist. (A "Pré-visualizar" do protótipo entra
 * com a prévia, T46: `/e/<token>/previa` ainda não existe.)
 */
export function ActionBar() {
  const { t, state, queue, api, format } = useEditor();
  const { playlist } = state.view;
  const published = playlist.status === "published";
  const blocker = publishBlocker(state.view);
  const [open, setOpen] = useState(false);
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
    setError(null);
    queue.flush(); // o texto que a pessoa acabou de digitar entra antes da data que a confirmação mostra
    setOpen(true);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    await queue.drain();
    if (queue.getSnapshot().pending.size > 0) {
      setError(t("editor.publishUnsaved"));
      setBusy(false);
      return;
    }
    const result = await queue.exec(() => api.publish());
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    setOpen(false);
    // O painel de compartilhar nasce com a `view` nova; leva a pessoa até ele.
    setTimeout(() => {
      const heading = document.getElementById("share-title");
      heading?.focus();
      heading?.scrollIntoView({ block: "start" });
    }, 0);
  }

  const hint = published
    ? null
    : blocker === "title"
      ? t("editor.needTitle")
      : blocker === "tracks"
        ? t("editor.needTracks")
        : null;

  return (
    <>
      <div className="action-bar">
        {hint ? (
          <p
            className="text-xs subtle center"
            id="publish-hint"
            style={{ marginBottom: "var(--space-2)" }}
          >
            {hint}
          </p>
        ) : null}
        <div className="action-bar__inner">
          {published && playlist.publicUrl ? (
            <>
              <a className="btn" href={playlist.publicUrl} target="_blank" rel="noreferrer">
                {t("editor.openPublic")}
              </a>
              <button className="btn btn--primary" type="button" disabled>
                <Icon name="check" />
                {t("editor.published")}
              </button>
            </>
          ) : (
            <button
              className="btn btn--primary"
              type="button"
              disabled={blocker !== null}
              aria-describedby={hint ? "publish-hint" : undefined}
              onClick={ask}
            >
              {t("editor.publish")}
            </button>
          )}
        </div>
      </div>

      {published ? null : (
        <dialog
          ref={dialog}
          className="dialog"
          aria-labelledby="publish-title"
          onClose={() => setOpen(false)}
        >
          <div className="stack" style={stackGap(3)}>
            <h2 className="section-title" id="publish-title">
              {t("editor.publishTitle", { title: playlist.title.trim() })}
            </h2>
            <p>{firstReleaseText(state.view, format, t)}</p>
            <p className="text-s muted">{t("editor.publishBody")}</p>
            {error ? (
              <p className="field-result" data-state="error" role="alert">
                {error}
              </p>
            ) : null}
            <div className="cluster">
              <button className="btn" type="button" onClick={() => setOpen(false)} disabled={busy}>
                {t("editor.cancel")}
              </button>
              <button
                className="btn btn--primary"
                type="button"
                onClick={() => void confirm()}
                disabled={busy}
              >
                {busy ? t("editor.publishing") : t("editor.publish")}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
