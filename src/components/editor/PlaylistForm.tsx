"use client";

import { MAX_CREATOR_NAME, MAX_DESCRIPTION, MAX_PLAYLIST_TITLE } from "@/core/limits";
import { useEditor } from "./EditorContext";
import { EditorSection } from "./EditorSection";
import { PLAYLIST } from "./editor-state";
import { fieldKey } from "./save-queue";
import { aboutSummary } from "./labels";
import { SelectField, TextField } from "./fields";
import { timezoneOptions } from "./timezones";

/** Os campos que ficam em "Sobre a playlist": o erro de outro (o epílogo, o tema) não abre esta seção. */
export const ABOUT_FIELDS = [
  "title",
  "description",
  "creatorName",
  "startDate",
  "releaseTime",
  "timezone",
  "calendarMode",
  "dayLengthSeconds",
] as const;

/** "Sobre a playlist": título, descrição, quem criou e o calendário. */
export function PlaylistForm({ autoFocusTitle }: { autoFocusTitle: boolean }) {
  const { t, state, bind, readOnly, format } = useEditor();
  const { playlist } = state.view;
  const calendarOff = readOnly || !playlist.calendarEditable;
  const mode = bind(PLAYLIST, "calendarMode");

  // Um erro novo num campo desta seção a abre, para a mensagem não ficar escondida.
  const hasError = ABOUT_FIELDS.some((field) => state.errors[fieldKey(PLAYLIST, field)]);

  return (
    <EditorSection
      id="about"
      title={t("editor.about")}
      summary={aboutSummary(state.view, format, t)}
      defaultOpen={playlist.status === "draft"}
      forceOpen={hasError}
    >
      <TextField
        id="pl-title"
        label={t("editor.playlistTitle")}
        bound={bind(PLAYLIST, "title")}
        maxLength={MAX_PLAYLIST_TITLE}
        disabled={readOnly}
        autoFocus={autoFocusTitle}
      />
      <TextField
        id="pl-desc"
        label={t("editor.description")}
        optionalText={t("editor.optional")}
        bound={bind(PLAYLIST, "description")}
        maxLength={MAX_DESCRIPTION}
        disabled={readOnly}
        multiline
        rows={2}
      />
      <TextField
        id="pl-creator"
        label={t("editor.creatorName")}
        optionalText={t("editor.optional")}
        hint={t("editor.creatorNameHint")}
        bound={bind(PLAYLIST, "creatorName")}
        maxLength={MAX_CREATOR_NAME}
        disabled={readOnly}
      />

      <div className="grid-2">
        <TextField
          id="pl-start"
          label={t("editor.startDate")}
          type="date"
          min="2000-01-01"
          max="2999-12-31"
          bound={bind(PLAYLIST, "startDate")}
          disabled={calendarOff}
          immediate
        />
        <TextField
          id="pl-time"
          label={t("editor.releaseTime")}
          type="time"
          bound={bind(PLAYLIST, "releaseTime")}
          disabled={calendarOff}
          immediate
        />
      </div>

      <SelectField
        id="pl-tz"
        label={t("editor.timezone")}
        bound={bind(PLAYLIST, "timezone")}
        options={timezoneOptions(playlist.timezone)}
        disabled={calendarOff}
      />

      {/* Sem `margin: 0`: a margem de cima é a do `.stack`. */}
      <fieldset
        className="field"
        style={{ border: 0, padding: 0, marginInline: 0, minInlineSize: 0 }}
      >
        <legend className="field__label" style={{ marginBottom: "var(--space-2)" }}>
          {t("editor.calendar")}
        </legend>
        <div className="segmented">
          <input
            type="radio"
            name="calendar-mode"
            id="mode-fixed"
            value="fixed"
            checked={mode.value === "fixed"}
            disabled={calendarOff}
            onChange={() => mode.onChange("fixed", true)}
            onFocus={mode.onFocus}
            onBlur={mode.onBlur}
          />
          <label htmlFor="mode-fixed">
            {t("editor.mode.fixed")}
            <small>{t("editor.mode.fixedHint")}</small>
          </label>
          <input
            type="radio"
            name="calendar-mode"
            id="mode-listener"
            value="per_listener"
            checked={mode.value === "per_listener"}
            disabled={calendarOff}
            onChange={() => mode.onChange("per_listener", true)}
            onFocus={mode.onFocus}
            onBlur={mode.onBlur}
          />
          <label htmlFor="mode-listener">
            {t("editor.mode.perListener")}
            <small>{t("editor.mode.perListenerHint")}</small>
          </label>
        </div>
        <p className="field__hint">{t("editor.modeAdvice")}</p>
        {mode.error ? (
          <p className="field-result" data-state="error" role="alert">
            {mode.error}
          </p>
        ) : null}
      </fieldset>

      {!readOnly && !playlist.calendarEditable ? (
        <p className="field__hint">{t("editor.calendarLocked")}</p>
      ) : null}
    </EditorSection>
  );
}
