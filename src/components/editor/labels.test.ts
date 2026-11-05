import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n";
import { createListenerFormat } from "../listener/format";
import { makeTrack, makeView } from "./fixtures";
import {
  aboutSummary,
  editorStatusLine,
  firstReleaseText,
  platformLabel,
  releaseLabel,
  tracksSummary,
} from "./labels";
import { makeT, pickEditorMessages } from "./messages";

const t = makeT(pickEditorMessages(getDictionary("pt-BR")));
const format = createListenerFormat("pt-BR", "America/Sao_Paulo", "1970-01-01T00:00:00.000Z");
const S = "s".repeat(22);

describe("platformLabel", () => {
  it("diz de onde a faixa toca", () => {
    const yt = makeTrack(1);
    expect(platformLabel(yt, t)).toBe("YouTube");
    expect(platformLabel({ ...yt, youtube: { ...yt.youtube!, music: true } }, t)).toBe(
      "YouTube Music",
    );
    expect(platformLabel({ ...yt, youtube: null, spotify: { id: S, url: "u" } }, t)).toBe(
      "Spotify",
    );
    expect(platformLabel({ ...yt, spotify: { id: S, url: "u" } }, t)).toBe("YouTube + Spotify");
  });
});

describe("releaseLabel", () => {
  const view = makeView([makeTrack(1, { releaseAt: "2026-12-01T11:00:00.000Z" })]);

  it("dia da semana, data e hora no fuso da playlist (8h em Brasília = 11h UTC)", () => {
    expect(releaseLabel(view.tracks[0]!, view.playlist, format)).toBe("ter., 1 de dez. · 8:00");
  });

  it("no fuso da playlist, não no de quem olha", () => {
    const lisbon = createListenerFormat("pt-BR", "Europe/Lisbon", "1970-01-01T00:00:00.000Z");
    expect(releaseLabel(view.tracks[0]!, view.playlist, lisbon)).toBe("ter., 1 de dez. · 11:00");
  });

  it("vazio antes da hidratação e no modo presente (cada pessoa tem o seu dia)", () => {
    expect(releaseLabel(view.tracks[0]!, view.playlist, null)).toBe("");
    const perListener = { ...view.playlist, calendarMode: "per_listener" as const };
    expect(releaseLabel(view.tracks[0]!, perListener, format)).toBe("");
  });
});

describe("tracksSummary", () => {
  it("conta as faixas; com a data da última só depois da hidratação e no modo 'todos juntos'", () => {
    const view = makeView([
      makeTrack(1, { releaseAt: "2026-12-01T11:00:00.000Z" }),
      makeTrack(2, { releaseAt: "2026-12-03T11:00:00.000Z" }),
    ]);
    expect(tracksSummary(view, null, t)).toBe("2 faixas");
    expect(tracksSummary(view, format, t)).toBe("2 faixas · até 3 de dez.");
    expect(
      tracksSummary(
        { ...view, playlist: { ...view.playlist, calendarMode: "per_listener" } },
        format,
        t,
      ),
    ).toBe("2 faixas");
  });

  it("uma, e nenhuma", () => {
    expect(tracksSummary(makeView([makeTrack(1)]), null, t)).toBe("1 faixa");
    expect(tracksSummary(makeView([]), format, t)).toBe("0 faixas");
  });
});

describe("firstReleaseText", () => {
  it("diz quando chega a primeira música", () => {
    const view = makeView([makeTrack(1, { releaseAt: "2026-12-01T11:00:00.000Z" })]);
    expect(firstReleaseText(view, format, t)).toBe(
      "A primeira música chega em ter., 1 de dez., 8:00.",
    );
  });

  it("modo presente: chega quando cada pessoa abrir", () => {
    const view = makeView([makeTrack(1)], { calendarMode: "per_listener" });
    expect(firstReleaseText(view, format, t)).toBe(
      "A primeira música chega quando cada pessoa abrir a playlist.",
    );
    expect(firstReleaseText(view, null, t)).toBe(
      "A primeira música chega quando cada pessoa abrir a playlist.",
    );
  });

  it("sem formato (antes da hidratação) ou sem faixa, não inventa uma data", () => {
    expect(firstReleaseText(makeView([makeTrack(1)]), null, t)).toBe("");
    expect(firstReleaseText(makeView([]), format, t)).toBe("");
  });
});

describe("editorStatusLine (T87)", () => {
  const view = (status: "draft" | "published" | "paused" | "removed", n: number) =>
    makeView(
      Array.from({ length: n }, (_, i) => makeTrack(i + 1)),
      { status },
    );

  it("o estado e a contagem, unidos por “ · ”", () => {
    expect(editorStatusLine(view("published", 6), t)).toBe("Publicada · 6 faixas");
    expect(editorStatusLine(view("draft", 3), t)).toBe("Rascunho · 3 faixas");
    expect(editorStatusLine(view("removed", 2), t)).toBe("Removida · 2 faixas");
    expect(editorStatusLine(view("paused", 4), t)).toBe("Pausada · 4 faixas");
  });

  it("só para convidados (T129): acrescenta “Só convidados”, também sem faixas", () => {
    const invite = (status: "draft" | "published", n: number) =>
      makeView(
        Array.from({ length: n }, (_, i) => makeTrack(i + 1)),
        { status, audience: "invite" },
      );
    expect(editorStatusLine(invite("published", 3), t)).toBe(
      "Publicada · 3 faixas · Só convidados",
    );
    expect(editorStatusLine(invite("draft", 0), t)).toBe("Rascunho · Só convidados");
  });

  it("uma faixa no singular, e nenhuma sem contagem", () => {
    expect(editorStatusLine(view("published", 1), t)).toBe("Publicada · 1 faixa");
    expect(editorStatusLine(view("draft", 0), t)).toBe("Rascunho");
    expect(editorStatusLine(view("removed", 0), t)).toBe("Removida");
  });
});

describe("aboutSummary (T91)", () => {
  const view = makeView([makeTrack(1, { releaseAt: "2026-12-01T11:00:00.000Z" })]);

  it("o modo e, depois da hidratação, quando a primeira música chega", () => {
    expect(aboutSummary(view, null, t)).toBe("Todos juntos");
    expect(aboutSummary(view, format, t)).toBe(
      "Todos juntos · A primeira música chega em ter., 1 de dez., 8:00",
    );
  });

  it("no modo presente, chega quando cada pessoa abrir", () => {
    const present = {
      ...view,
      playlist: { ...view.playlist, calendarMode: "per_listener" as const },
    };
    expect(aboutSummary(present, format, t)).toBe(
      "No ritmo de cada um · A primeira música chega quando cada pessoa abrir a playlist",
    );
  });
});
