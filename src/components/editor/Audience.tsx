"use client";

import { useState } from "react";
import { BusyButton } from "../shared/BusyButton";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { EditorSection } from "./EditorSection";
import { errorMessage } from "./errors";
import { Invites } from "./Invites";
import { audienceChangeNeedsConfirm, audienceConfirmKeys, openedCount } from "./invites";

type Audience = "link" | "invite";

/**
 * “Quem pode ouvir” (M9, 12 · 8.7): **quem tiver o link** (padrão, como sempre) ou **só quem eu convidar**. Com a
 * segunda, aparecem os convites. Numa playlist que já está no ar (publicada ou pausada) a mudança pede confirmação
 * na própria página, porque tira ou dá acesso a quem já tem o link; num rascunho vale na hora. A seção nasce fechada,
 * como Tema e Respostas.
 */
export function Audience() {
  const { t, state, queue, api } = useEditor();
  const { playlist, invites } = state.view;
  const live = audienceChangeNeedsConfirm(playlist.status);
  // A mudança que espera confirmação (só no ar): a audiência que se vê continua a de agora até o servidor responder.
  const [pending, setPending] = useState<Audience | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function apply(audience: Audience) {
    setBusy(true);
    setError(null);
    await queue.drain(); // o que ainda ia para o servidor entra antes da mudança
    const result = await queue.exec(() => api.patchPlaylist({ audience }));
    setBusy(false);
    if (!result.ok) {
      setError(errorMessage(result, t));
      return;
    }
    setPending(null);
  }

  function choose(audience: Audience) {
    if (busy || audience === playlist.audience) return;
    setError(null);
    if (live) setPending(audience);
    else void apply(audience);
  }

  const inviteOnly = playlist.audience === "invite";
  const count = invites.items.length;
  const opened = openedCount(invites.items);
  const summary = inviteOnly
    ? [
        t("editor.audienceInvite"),
        count === 1 ? t("editor.inviteCountOne") : t("editor.inviteCountMany", { n: count }),
        opened === 1 ? t("editor.inviteOpenedOne") : t("editor.inviteOpenedMany", { n: opened }),
      ].join(" · ")
    : t("editor.audienceLink");

  return (
    <EditorSection id="audience" title={t("editor.audienceSection")} summary={summary}>
      <div className="segmented" role="radiogroup" aria-labelledby="audience-title">
        <input
          type="radio"
          name="audience"
          id="audience-link"
          checked={!inviteOnly}
          disabled={busy}
          onChange={() => choose("link")}
        />
        <label htmlFor="audience-link">
          {t("editor.audienceLink")}
          <small>{t("editor.audienceLinkHint")}</small>
        </label>
        <input
          type="radio"
          name="audience"
          id="audience-invite"
          checked={inviteOnly}
          disabled={busy}
          onChange={() => choose("invite")}
        />
        <label htmlFor="audience-invite">
          {t("editor.audienceInvite")}
          <small>{t("editor.audienceInviteHint")}</small>
        </label>
      </div>

      {pending ? (
        <div className="stack" style={stackGap(2)} role="group" aria-labelledby="audience-confirm">
          <p className="text-s" id="audience-confirm">
            {t(audienceConfirmKeys(pending).text)}
          </p>
          <div className="cluster">
            <button
              className="btn btn--sm"
              type="button"
              disabled={busy}
              onClick={() => setPending(null)}
            >
              {t("editor.cancel")}
            </button>
            <BusyButton
              className="btn btn--primary btn--sm"
              type="button"
              busy={busy}
              busyLabel={t("editor.saving")}
              onClick={() => void apply(pending)}
            >
              {t(audienceConfirmKeys(pending).action)}
            </BusyButton>
          </div>
        </div>
      ) : null}

      {error ? (
        <p className="field-result" data-state="error" role="alert">
          {error}
        </p>
      ) : null}

      {inviteOnly ? <Invites /> : null}
    </EditorSection>
  );
}
