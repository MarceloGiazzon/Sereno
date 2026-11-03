"use client";

import { THEMES, type Theme } from "@/core/themes";
import { EditorSection } from "./EditorSection";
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
    <EditorSection
      id="theme"
      title={t("editor.theme")}
      forceOpen={Boolean(theme.error)}
      summary={
        <span className="theme-summary">
          <ThemePreview theme={theme.value as Theme} />
          {t(`theme.${theme.value as Theme}`)}
        </span>
      }
    >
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
      {theme.error ? (
        <p className="field-result" data-state="error" role="alert">
          {theme.error}
        </p>
      ) : null}
    </EditorSection>
  );
}
