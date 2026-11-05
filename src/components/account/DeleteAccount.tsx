"use client";

import { useEffect, useRef, useState } from "react";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { errorText } from "./auth-api";
import { FormMessage } from "./fields";
import type { AccountLabels } from "./labels";
import { deleteAccount, type AccountView } from "./me-api";
import { navigate } from "./navigate";

/** O que se digita para confirmar: o e-mail; sem e-mail, o nome; sem nenhum dos dois, a palavra da língua. */
export const confirmWhat = (view: AccountView, word: string): string =>
  view.email ?? (view.displayName.trim() !== "" ? view.displayName.trim() : word);

/**
 * “Apagar a conta” (R26-6), num diálogo da própria página (nada de `confirm()`): a pessoa digita o e-mail (ou o nome) e
 * escolhe, com a caixa **marcada** por padrão, se as playlists que criou saem junto. O Esc não fecha durante o envio.
 */
export function DeleteAccount({
  view,
  labels,
  onSignedOut,
}: {
  view: AccountView;
  labels: AccountLabels;
  onSignedOut: () => void;
}) {
  const t = labels.del;
  const what = confirmWhat(view, t.word);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deletePlaylists, setDeletePlaylists] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function ask() {
    setTyped("");
    setError(null);
    setDeletePlaylists(true);
    setOpen(true);
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await deleteAccount({ confirm: typed, deletePlaylists });
    if (result.ok) {
      navigate("/"); // fica ocupado até a página trocar
      return;
    }
    setBusy(false);
    if (result.status === 401 && result.code === "UNAUTHENTICATED") return onSignedOut();
    setError(errorText(result, labels.errors));
  }

  const matches = typed.trim().toLowerCase() === what.toLowerCase();

  return (
    <section className="danger-zone" aria-labelledby="account-delete-open">
      <button
        className="btn btn--danger btn--sm"
        type="button"
        id="account-delete-open"
        onClick={ask}
      >
        {t.open}
      </button>
      <p className="text-xs subtle">{t.hint}</p>

      <dialog
        ref={dialog}
        className="dialog"
        aria-labelledby="account-delete-title"
        onCancel={(event) => {
          if (busy) event.preventDefault(); // Esc no meio do envio (T103)
        }}
        onClose={() => {
          if (busy) dialog.current?.showModal();
          else setOpen(false);
        }}
      >
        <div className="stack" style={stackGap(3)}>
          <h2 className="section-title" id="account-delete-title">
            {t.title}
          </h2>
          <p className="text-s muted">{t.body}</p>
          {view.ownedPlaylists > 0 ? (
            <div className="field">
              <label className="field__row field__row--center" htmlFor="account-delete-playlists">
                <span>{t.playlists.replace("{n}", String(view.ownedPlaylists))}</span>
                <input
                  id="account-delete-playlists"
                  type="checkbox"
                  checked={deletePlaylists}
                  disabled={busy}
                  aria-describedby="account-delete-playlists-hint"
                  onChange={(event) => setDeletePlaylists(event.target.checked)}
                />
              </label>
              <p className="field__hint" id="account-delete-playlists-hint">
                {t.playlistsHint}
              </p>
            </div>
          ) : null}
          <div className="field">
            <label className="field__label" htmlFor="account-delete-confirm">
              {t.confirm.replace("{what}", what)}
            </label>
            <input
              className="input"
              id="account-delete-confirm"
              type="text"
              value={typed}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              readOnly={busy}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <div className="cluster">
            <button
              className="btn"
              type="button"
              onClick={() => {
                if (!busy) setOpen(false);
              }}
              aria-disabled={busy || undefined}
            >
              {t.cancel}
            </button>
            <BusyButton
              className="btn btn--danger"
              type="button"
              onClick={() => void confirm()}
              disabled={!matches}
              busy={busy}
              busyLabel={t.deleting}
            >
              {t.action}
            </BusyButton>
          </div>
        </div>
      </dialog>
    </section>
  );
}
