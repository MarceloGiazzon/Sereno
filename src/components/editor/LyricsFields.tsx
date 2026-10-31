"use client";

import { useMemo, useState } from "react";
import { MAX_TRACK_TEXT } from "@/core/limits";
import type { EditorTrack } from "@/server/views/editor";
import { Icon } from "../icons/Icon";
import { langLabel } from "../listener/format";
import { stackGap } from "../shared/css";
import { useEditor, type Bound } from "./EditorContext";
import { trackScope, valueOf } from "./editor-state";
import { SelectField, TextField } from "./fields";
import {
  chordsPatch,
  createLanguageNamer,
  defaultLanguage,
  languageChoices,
  primaryLanguage,
  showTextCount,
  textPatch,
} from "./lyrics";
import { fieldKey } from "./save-queue";

const noop = () => {};

/** Uma lista de escolha que não passa pela fila de texto: quem decide o que mandar é o `onChange`. */
const choice = (value: string, onChange: (value: string) => void): Bound => ({
  value,
  error: undefined,
  onChange,
  onFocus: noop,
  onBlur: noop,
});

/**
 * Letra, tradução e cifra da faixa; a letra e a tradução com o idioma de cada uma. Valem mesmo depois
 * da liberação (o servidor as deixa fora dos campos que travam), então só a playlist removida as desabilita.
 *
 * O servidor guarda texto e idioma juntos e apaga o texto em branco. Por isso o idioma escolhido
 * quando ainda não há texto fica só neste componente (`…Choice`), e vai com o texto quando ele vier.
 */
export function LyricsFields({ track }: { track: EditorTrack }) {
  const { t, state, queue, bind, format, readOnly, locale } = useEditor();
  // Começa no idioma guardado: quem apaga o texto inteiro para digitar outro não vê o idioma voltar ao
  // padrão (nem o campo da tradução sumir) quando o servidor remove o texto em branco.
  const [lyricsChoice, setLyricsChoice] = useState<string | null>(track.lyrics?.lang ?? null);
  const [translationChoice, setTranslationChoice] = useState<string | null>(
    track.translation?.lang ?? null,
  );

  // `format` é `null` até a hidratação, e o nome vindo do `Intl` pode diferir entre o Node e o
  // navegador: até lá aparece o código ("ES"), como na aba do ouvinte.
  const hydrated = format !== null;
  const nameOf = useMemo(
    () => (hydrated ? createLanguageNamer(locale) : langLabel),
    [hydrated, locale],
  );

  const scope = trackScope(track.id);
  const lyricsBody = valueOf(state, fieldKey(scope, "lyrics"));
  const translationBody = valueOf(state, fieldKey(scope, "translation"));
  const chordsBody = valueOf(state, fieldKey(scope, "chords"));
  const lyricsLang = lyricsChoice ?? track.lyrics?.lang ?? defaultLanguage(locale);
  const translationLang = translationChoice ?? track.translation?.lang ?? "";
  const hasTranslationLang = translationLang !== "";

  const lyrics = bind(scope, "lyrics", (body) => textPatch(lyricsLang, body));
  const translation = bind(scope, "translation", (body) => textPatch(translationLang, body));
  const chords = bind(scope, "chords", chordsPatch);

  /** Sem texto não há o que mandar: o servidor não guarda idioma sozinho. */
  function sendLanguage(kind: "lyrics" | "translation", lang: string, body: string) {
    const patch = textPatch(lang, body);
    if (patch) queue.set(scope, kind, patch, { immediate: true });
  }

  const lyricsOptions = languageChoices(lyricsLang).map((id) => ({ id, label: nameOf(id) }));
  const translationOptions = [
    {
      id: "",
      label: t("editor.translationNone"),
      // Escolher "Nenhuma" com texto apagaria a tradução num toque; para tirá-la, apaga-se o texto antes.
      disabled: translationBody.trim() !== "",
    },
    ...languageChoices(translationLang).map((id) => ({ id, label: nameOf(id) })),
  ];

  const counter = (value: string) =>
    showTextCount(value.length, MAX_TRACK_TEXT) ? (
      <span className="text-xs subtle">
        {t("editor.noteCount", { n: value.length, max: MAX_TRACK_TEXT })}
      </span>
    ) : undefined;

  return (
    <details className="disclosure disclosure--field">
      <summary>
        <span>
          {t("editor.lyricsSummary")}{" "}
          <small className="subtle" style={{ fontWeight: 400 }}>
            {t("editor.optional")}
          </small>
        </span>
        <Icon name="chevron" />
      </summary>
      <div className="disclosure__body stack" style={stackGap(3)}>
        <div className="grid-2">
          <SelectField
            id={`t-${track.id}-lyrics-lang`}
            label={t("editor.lyricsLang")}
            bound={choice(primaryLanguage(lyricsLang), (lang) => {
              setLyricsChoice(lang);
              sendLanguage("lyrics", lang, lyricsBody);
            })}
            options={lyricsOptions}
            disabled={readOnly}
          />
          <SelectField
            id={`t-${track.id}-translation-lang`}
            label={t("editor.translationLang")}
            bound={choice(primaryLanguage(translationLang), (lang) => {
              setTranslationChoice(lang);
              sendLanguage("translation", lang, translationBody);
            })}
            options={translationOptions}
            disabled={readOnly}
          />
        </div>
        <TextField
          id={`t-${track.id}-lyrics`}
          label={t("editor.lyrics")}
          bound={lyrics}
          multiline
          rows={6}
          lang={lyricsLang}
          maxLength={MAX_TRACK_TEXT}
          placeholder={t("editor.lyricsPlaceholder")}
          disabled={readOnly}
          counter={counter(lyricsBody)}
        />
        {hasTranslationLang ? (
          <TextField
            id={`t-${track.id}-translation`}
            label={t("editor.translation")}
            bound={translation}
            multiline
            rows={6}
            lang={translationLang}
            maxLength={MAX_TRACK_TEXT}
            placeholder={t("editor.translationPlaceholder")}
            disabled={readOnly}
            hint={t("editor.translationHint")}
            counter={counter(translationBody)}
          />
        ) : null}
        <TextField
          id={`t-${track.id}-chords`}
          label={t("editor.chords")}
          bound={chords}
          multiline
          rows={6}
          maxLength={MAX_TRACK_TEXT}
          placeholder={t("editor.chordsPlaceholder")}
          disabled={readOnly}
          hint={t("editor.chordsHint")}
          counter={counter(chordsBody)}
          className="textarea--mono"
        />
        <p className="field__hint">{t("editor.lyricsHint")}</p>
      </div>
    </details>
  );
}
