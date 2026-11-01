"use client";

import { useState } from "react";
import { useEditor } from "./EditorContext";

/** O endereço do arquivo da playlist (T72). O token já viaja assim nas outras rotas do editor. */
export const exportUrl = (token: string) => `/api/edit/${encodeURIComponent(token)}/export`;

/**
 * "Baixar uma cópia", antes de apagar: um JSON com tudo o que quem cria escreveu, no formato do
 * `pnpm seed:json`. Existe antes e depois de publicar, e também na playlist removida (o texto é de
 * quem criou). Espera o que ainda está indo para o servidor, para o arquivo não sair sem a última
 * mudança.
 */
export function PlaylistFile() {
  const { t, token, queue } = useEditor();
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    try {
      await queue.drain();
      const link = document.createElement("a");
      link.href = exportUrl(token);
      link.rel = "noreferrer";
      link.click();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cluster" aria-label={t("editor.fileSection")}>
      <button className="btn btn--sm" type="button" onClick={() => void download()} disabled={busy}>
        {t("editor.export")}
      </button>
      <p className="text-xs subtle">{t("editor.exportHint")}</p>
    </section>
  );
}
