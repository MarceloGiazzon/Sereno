"use client";

import { useState } from "react";
import { stackGap } from "../shared/css";
import { BusyButton } from "../shared/BusyButton";
import { useEditor } from "./EditorContext";
import { errorMessage } from "./errors";

/**
 * “Guardar na minha conta” (M9, D12): para quem abriu o editor pelo link de edição **com a sessão aberta** e a playlist
 * ainda não tem dono. Depois disso a playlist abre em `/e/<id>` em qualquer aparelho. Some quando não há o que guardar,
 * mas a mensagem de pronto fica.
 */
export function AttachToAccount() {
  const { t, state, queue, api } = useEditor();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!state.view.access.canAttach && !done) return null;

  async function attach() {
    if (busy) return;
    setBusy(true);
    setError(null);
    await queue.drain(); // o que ainda ia para o servidor não chega depois
    const result = await queue.exec(() => api.attach());
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    setDone(true);
  }

  return (
    <section className="card stack" style={stackGap(3)} aria-labelledby="attach-title">
      <h2 className="section-title" id="attach-title">
        {t("editor.attachTitle")}
      </h2>
      {done ? (
        <p role="status">{t("editor.attached")}</p>
      ) : (
        <>
          <p className="text-s muted">{t("editor.attachBody")}</p>
          <div>
            <BusyButton
              className="btn"
              type="button"
              busy={busy}
              busyLabel={t("editor.attaching")}
              onClick={() => void attach()}
            >
              {t("editor.attach")}
            </BusyButton>
          </div>
        </>
      )}
      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
