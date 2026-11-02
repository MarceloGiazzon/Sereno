"use client";

import { THEMES, type Theme } from "@/core/themes";
import { useEditor } from "./EditorContext";
import { PLAYLIST } from "./editor-state";

/**
 * A amostra de um tema, um mini cartão com só tokens: o fundo, um cartão com título, linha e pílula
 * de acento (os estilos estão em `components.css`; os tokens vêm de `data-palette`, em `themes.css`).
 * Fica dentro do editor, que segue nas cores de sempre; só a amostra troca de paleta. Mostra a
 * variante do esquema de agora do editor.
 */
export function ThemePreview({ theme }: { theme: Theme }) {
  return (
    <span className="theme-preview" data-palette={theme} aria-hidden="true">
      <span className="theme-preview__card">
        <span className="theme-preview__title" />
        <span className="theme-preview__line" />
        <span className="theme-preview__pill">
          <span className="theme-preview__dot" />
        </span>
      </span>
    </span>
  );
}

/** "Tema" (T79): as cores da página de quem ouve. Salva na hora, como o modo do calendário. */
export function ThemePicker() {
  const { t, bind, readOnly } = useEditor();
  const theme = bind(PLAYLIST, "theme");

  return (
    <section className="card stack" aria-labelledby="theme-title">
      <h2 className="section-title" id="theme-title">
        {t("editor.theme")}
      </h2>
      <p className="muted text-s">{t("editor.themeLead")}</p>
      <div className="theme-grid" role="radiogroup" aria-labelledby="theme-title">
        {THEMES.map((id) => (
          <label key={id} htmlFor={`theme-${id}`} className="theme-option">
            <ThemePreview theme={id} />
            <span className="theme-option__name">
              <input
                type="radio"
                name="playlist-theme"
                id={`theme-${id}`}
                value={id}
                checked={theme.value === id}
                disabled={readOnly}
                onChange={() => theme.onChange(id, true)}
                onFocus={theme.onFocus}
                onBlur={theme.onBlur}
              />
              <span className="text-xs">{t(`theme.${id}`)}</span>
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
