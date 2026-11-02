"use client";

import { THEMES, type Theme } from "@/core/themes";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { PLAYLIST } from "./editor-state";

const grid = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(9.5rem, 1fr))",
  gap: "var(--space-2)",
} as const;

const option = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-1)",
  minHeight: "var(--tap-min)",
  padding: "var(--space-2)",
  border: "1px solid var(--c-line)",
  borderRadius: "var(--radius-s)",
  cursor: "pointer",
} as const;

const dot = (color: string) => ({
  inlineSize: "0.625rem",
  blockSize: "0.625rem",
  borderRadius: "var(--radius-pill)",
  background: color,
});

/**
 * A amostra de um tema: o acento e a tinta de `data-palette` (em `themes.css`) sobre o fundo dele. Fica dentro
 * do editor, que segue nas cores de sempre; só a amostra troca de paleta.
 */
export function ThemeSwatch({ theme }: { theme: Theme }) {
  return (
    <span
      data-palette={theme}
      aria-hidden="true"
      style={{
        display: "inline-flex",
        gap: "2px",
        padding: "3px",
        borderRadius: "var(--radius-s)",
        border: "1px solid var(--c-line)",
        background: "var(--c-bg)",
        flex: "none",
      }}
    >
      <span style={dot("var(--c-accent)")} />
      <span style={dot("var(--c-ink)")} />
    </span>
  );
}

/** "Tema" (T79): as cores da página de quem ouve. Salva na hora, como o modo do calendário. */
export function ThemePicker() {
  const { t, bind, readOnly } = useEditor();
  const theme = bind(PLAYLIST, "theme");

  return (
    <section className="card stack" style={stackGap(4)} aria-labelledby="theme-title">
      <h2 className="section-title" id="theme-title">
        {t("editor.theme")}
      </h2>
      <p className="muted text-s">{t("editor.themeLead")}</p>
      <div role="radiogroup" aria-labelledby="theme-title" style={grid}>
        {THEMES.map((id) => (
          <label key={id} htmlFor={`theme-${id}`} style={option}>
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
            <ThemeSwatch theme={id} />
            <span className="text-s" style={{ minWidth: 0, overflowWrap: "break-word" }}>
              {t(`theme.${id}`)}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
