"use client";

import { MAX_EPILOGUE } from "@/core/limits";
import { stackGap } from "../shared/css";
import { useEditor } from "./EditorContext";
import { PLAYLIST } from "./editor-state";
import { TextField } from "./fields";

/**
 * O epílogo (T76), no fim da lista de faixas: um último bilhete, sem música, que chega no dia
 * seguinte ao da última faixa. Vazio é não ter. Trava como uma faixa liberada: depois que chegou
 * para alguém, não muda. A data só aparece no calendário fixo e depois da hidratação.
 */
export function EpilogueField() {
  const { t, state, bind, format, readOnly } = useEditor();
  const { playlist, limits } = state.view;
  const epilogue = bind(PLAYLIST, "epilogue");
  const locked = !playlist.epilogueEditable;
  const when =
    format && playlist.calendarMode === "fixed" && playlist.epilogueReleaseAt
      ? t("editor.epilogueWhen", {
          date: `${format.weekdayDate(playlist.epilogueReleaseAt)} · ${format.time(playlist.epilogueReleaseAt)}`,
        })
      : "";

  return (
    <div className="card card--quiet stack" style={stackGap(2)}>
      <TextField
        id="pl-epilogue"
        label={t("editor.epilogue")}
        optionalText={t("editor.optional")}
        hint={locked ? t("editor.epilogueLocked") : `${t("editor.epilogueHint")} ${when}`.trim()}
        bound={epilogue}
        maxLength={MAX_EPILOGUE}
        disabled={readOnly || locked}
        multiline
        rows={3}
        counter={
          <span className="text-xs subtle">
            {t("editor.noteCount", { n: epilogue.value.length, max: limits.maxEpilogue })}
          </span>
        }
      />
    </div>
  );
}
