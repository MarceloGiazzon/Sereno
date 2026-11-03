"use client";

import { useState, type FormEvent } from "react";
import { Icon } from "../icons/Icon";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";
import { recognizeLink } from "./link-input";

/** "Adicionar o dia N": cola um link (reconhecido na hora, sem rede) e envia. O servidor busca título e artista. */
export function AddTrack() {
  const { t, state, queue, api, dispatch } = useEditor();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { tracks, limits } = state.view;
  const full = tracks.length >= limits.maxTracks;

  const recognized = recognizeLink(text);
  const recognition: { text: string; state: "ok" | "error" | "" } = busy
    ? { text: t("editor.adding"), state: "ok" }
    : { text: recognized.key ? t(recognized.key) : "", state: recognized.state };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || full || recognized.state !== "ok") return;
    setBusy(true);
    setError(null);
    const result = await queue.exec(() => api.addTrack({ url: text.trim() }));
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    setText("");
    const added = result.view.tracks.at(-1);
    if (added) dispatch({ type: "open", id: added.id }); // a faixa nova abre, pronta para o bilhete
  }

  return (
    <form className="card card--quiet stack" style={stackGap(3)} onSubmit={(e) => void submit(e)}>
      <div className="field">
        <label className="field__label" htmlFor="new-link">
          {t("editor.addDay", { n: tracks.length + 1 })}
        </label>
        <div className="copy-field">
          <input
            className="input input--mono"
            id="new-link"
            type="url"
            inputMode="url"
            autoComplete="off"
            placeholder={t("editor.pastePlaceholder")}
            value={text}
            disabled={full}
            // Só leitura (não `disabled`) durante o envio: o campo mantém o foco e o teclado do celular
            // não fecha a cada faixa adicionada (T103).
            readOnly={busy}
            aria-describedby="new-link-result new-link-hint"
            onChange={(event) => {
              setText(event.target.value);
              setError(null);
            }}
          />
          <button
            className="btn btn--primary"
            type="submit"
            aria-label={t("editor.add")}
            aria-busy={busy || undefined}
            aria-disabled={busy || undefined}
            disabled={full || recognized.state !== "ok"}
          >
            <Icon name="plus" />
          </button>
        </div>
        <p
          className="field-result"
          id="new-link-result"
          aria-live="polite"
          data-state={error ? "error" : recognition.state}
        >
          {error ?? recognition.text}
        </p>
        <p className="field__hint" id="new-link-hint">
          {full ? t("editor.addLimit", { max: limits.maxTracks }) : t("editor.addHint")}
        </p>
      </div>
    </form>
  );
}
