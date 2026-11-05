"use client";

import Link from "next/link";
import { Icon } from "../icons/Icon";
import { CopyButton } from "../shared/CopyButton";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { SendToMe } from "./SendToMe";

/** Só existe depois de publicar: o link para quem vai ouvir e o link de edição, que é secreto. */
export function SharePanel() {
  const { t, state, editUrl } = useEditor();
  const publicUrl = state.view.playlist.publicUrl;
  const owner = state.view.access.via === "owner";
  if (!publicUrl) return null;
  const labels = { copy: t("editor.copy"), copied: t("open.copied"), failed: t("open.copyFailed") };

  return (
    <section aria-labelledby="share-title">
      <div className="card stack" style={stackGap(4)}>
        <h2 className="section-title" id="share-title" tabIndex={-1}>
          {t("editor.share")}
        </h2>

        <div className="field">
          <label className="field__label" htmlFor="public-link">
            {t("editor.publicLink")}
          </label>
          <div className="copy-field">
            <input
              className="input input--mono"
              id="public-link"
              type="text"
              readOnly
              value={publicUrl}
            />
            <CopyButton text={publicUrl} labels={labels} className="btn" />
          </div>
          <p className="field__hint">{t("editor.publicLinkHint")}</p>
          {state.view.playlist.audience === "invite" ? (
            <p className="field__hint" role="note">
              {t("editor.shareInviteOnly")}
            </p>
          ) : null}
        </div>

        {owner ? (
          // Aberta pela conta: não há link de edição na tela (a chave é o id da playlist, que não é segredo para
          // ninguém além do dono, mas também não é um link). Para editar de outro aparelho, é só entrar.
          <div className="stack" style={stackGap(2)}>
            <p className="text-s muted">{t("editor.ownedHint")}</p>
            <div>
              <Link className="btn btn--sm" href="/conta">
                {t("editor.ownedLink")}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="callout callout--warn" role="note">
              <Icon name="key" />
              <span>{t("editor.editLinkWarning")}</span>
            </div>

            <div className="field">
              <label className="field__label" htmlFor="edit-link">
                {t("editor.editLink")}
              </label>
              <div className="copy-field">
                <input
                  className="input input--mono"
                  id="edit-link"
                  type="text"
                  readOnly
                  value={editUrl}
                />
                <CopyButton text={editUrl} labels={labels} className="btn" />
              </div>
              <div className="cluster">
                <SendToMe url={editUrl} label={t("editor.sendToMe")} />
                <span className="text-xs subtle">{t("editor.savedHere")}</span>
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
