import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ListenerScreen } from "@/components/listener/ListenerScreen";
import { createT } from "@/i18n";
import type { ListenerTrack, ListenerView, PublicPlaylist } from "@/server/views/listener";

// Os componentes cliente são trocados por marcadores que mostram as props recebidas: aqui só se
// confere que a tela entrega a cada um o que ele precisa (o que eles fazem no aparelho é visto no
// navegador). O roteador do app só existe dentro do Next.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/components/listener/OpenButtons", () => ({
  OpenButtons: (p: { slug: string; position: number; links: unknown }) =>
    createElement("i", {
      "data-open-buttons": `${p.slug}|${p.position}|${JSON.stringify(p.links)}`,
    }),
}));
vi.mock("@/components/listener/HeardMarker", () => ({
  HeardMarker: (p: {
    slug: string;
    position: number;
    labels: { heard: string; notHeard: string };
  }) =>
    createElement("i", {
      "data-heard-marker": `${p.slug}|${p.position}|${p.labels.heard}|${p.labels.notHeard}`,
    }),
}));
vi.mock("@/components/listener/InAppNotice", () => ({
  InAppNotice: (p: { text: string }) => createElement("i", { "data-in-app-notice": p.text }),
}));
vi.mock("@/components/listener/LyricsTabs", () => ({
  LyricsTabs: (p: { lyrics: unknown; translation: unknown; chords: unknown; labels: unknown }) =>
    createElement("i", {
      "data-lyrics-tabs": JSON.stringify([p.lyrics, p.translation, p.chords, p.labels]),
    }),
}));
vi.mock("@/components/listener/NotifyButton", () => ({
  NotifyButton: (p: { slug: string; labels: unknown }) =>
    createElement("i", { "data-notify-button": JSON.stringify([p.slug, p.labels]) }),
}));
vi.mock("@/components/listener/ReportLink", () => ({
  ReportLink: (p: { slug: string; labels: unknown }) =>
    createElement("i", { "data-report-link": JSON.stringify([p.slug, p.labels]) }),
}));
vi.mock("@/components/listener/ScrambleNote", () => ({ ScrambleNote: () => null }));
vi.mock("@/components/shared/Countdown", () => ({
  Countdown: (p: { targetIso: string; serverNowIso: string; daysTemplate: string }) =>
    createElement("i", { "data-countdown": `${p.targetIso}|${p.serverNowIso}|${p.daysTemplate}` }),
}));

const t = createT("pt-BR");
const SLUG = "advento-k7qx9m2p";
const SERVER_NOW = "2026-12-03T15:00:00.000Z";

const playlist: PublicPlaylist = {
  slug: SLUG,
  title: "Advento",
  description: null,
  creatorName: "Ana",
  trackCount: 4,
  releasedCount: 3,
  calendarMode: "fixed",
  timezone: "UTC",
  releaseTime: "08:00",
  finished: false,
  theme: "sereno",
};

const released = (
  position: number,
  extra: Partial<Extract<ListenerTrack, { phase: "released" }>> = {},
): ListenerTrack => ({
  position,
  phase: "released",
  releaseAt: `2026-12-0${position}T08:00:00.000Z`,
  title: `Título ${position}`,
  artist: `Artista ${position}`,
  coverUrl: null,
  links: { youtube: { id: `yt${position}_AAAAAAA`, start: 0, music: false } },
  note: null,
  lyrics: null,
  translation: null,
  chords: null,
  ...extra,
});

const view = (over: Partial<Extract<ListenerView, { kind: "ready" }>> = {}): ListenerView => ({
  kind: "ready",
  playlist,
  serverNow: SERVER_NOW,
  repliesOpen: false,
  tracks: [
    released(1),
    released(2),
    released(3, {
      lyrics: { lang: "es", body: "letra" },
      translation: { lang: "pt-BR", body: "tradução" },
      chords: { body: "[C]letra" },
    }),
    {
      position: 4,
      phase: "locked",
      releaseAt: "2026-12-04T08:00:00.000Z",
      revealStartAt: "2026-12-03T08:00:00.000Z",
    },
  ],
  ...over,
});

const render = (v: ListenerView) =>
  renderToStaticMarkup(createElement(ListenerScreen, { view: v, t, locale: "pt-BR" }));

const attr = (html: string, name: string) =>
  [...html.matchAll(new RegExp(`data-${name}="([^"]*)"`, "g"))].map((m) =>
    (m[1] ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&"),
  );

describe("o que a tela entrega aos componentes cliente", () => {
  const html = render(view());

  it("OpenButtons: slug, posição e links da faixa de hoje, e só dela", () => {
    expect(attr(html, "open-buttons")).toEqual([
      `${SLUG}|3|{"youtube":{"id":"yt3_AAAAAAA","start":0,"music":false}}`,
    ]);
  });

  it("LyricsTabs: letra, tradução, cifra e rótulos já com a língua", () => {
    const [raw] = attr(html, "lyrics-tabs");
    const [lyrics, translation, chords, labels] = JSON.parse(raw ?? "null");
    expect(lyrics).toEqual({ lang: "es", body: "letra" });
    expect(translation).toEqual({ lang: "pt-BR", body: "tradução" });
    expect(chords).toEqual({ body: "[C]letra" });
    expect(labels).toEqual({
      list: "Letra da música",
      original: "Original · ES",
      translation: "Tradução · PT",
      chords: "Cifra",
      // Texto, não função: o servidor não manda função ao cliente. O `{n}` é preenchido lá.
      chordsView: {
        transpose: "Transpor",
        down: "Descer um semitom",
        up: "Subir um semitom",
        reset: "Tom original",
        original: "Tom original",
        shifted: "{n} semitons",
        shiftedOne: "{n} semitom",
      },
    });
  });

  it("HeardMarker: um por faixa liberada que não é a de hoje, com slug e posição certos", () => {
    expect(attr(html, "heard-marker")).toEqual([
      `${SLUG}|1|Ouvida|Não ouvida`,
      `${SLUG}|2|Ouvida|Não ouvida`,
    ]);
  });

  it("Countdown: o alvo é a liberação da próxima faixa e a hora é a do servidor", () => {
    expect(attr(html, "countdown")).toEqual([`2026-12-04T08:00:00.000Z|${SERVER_NOW}|{n} dias`]);
  });

  it("NotifyButton (T42): o slug e os textos já traduzidos, ao lado do botão do calendário", () => {
    const [raw] = attr(html, "notify-button");
    const [slug, labels] = JSON.parse(raw ?? "null");
    expect(slug).toBe(SLUG);
    expect(labels).toEqual({
      notify: "Avisar quando chegar",
      on: "Avisos ativados neste aparelho.",
      off: "Desativar avisos",
      turningOn: "Ativando avisos…",
      turningOff: "Desativando avisos…",
      denied:
        "As notificações estão bloqueadas neste navegador. Libere nas configurações do site para receber os avisos.",
      error: "Não foi possível mudar os avisos agora. Tente de novo.",
      ios: "Adicione à tela de início para receber avisos",
      install: {
        title: "Receba os avisos no iPhone",
        lead: "No iPhone, os avisos só funcionam com o Sereno na tela de início. O calendário funciona sem isso.",
        titleIpad: "Receba os avisos no iPad",
        leadIpad:
          "No iPad, os avisos só funcionam com o Sereno na tela de início. O calendário funciona sem isso.",
        steps: [
          "Toque em Compartilhar (se não aparecer, toque antes em ⋯).",
          "Escolha Adicionar à Tela de Início.",
          "Abra o Sereno pelo ícone novo e toque em Avisar quando chegar.",
        ],
        dismiss: "Agora não",
      },
    });
    const section = html.indexOf('id="reminders-title"');
    const group = html.slice(
      html.indexOf('<div class="cluster"', section),
      html.indexOf("</section>", section),
    );
    expect(group.indexOf("calendario.ics")).toBeGreaterThan(-1);
    expect(group.indexOf("data-notify-button")).toBeGreaterThan(group.indexOf("calendario.ics"));
  });

  it("NotifyButton: só o slug e os rótulos chegam ao cliente, nada das faixas", () => {
    const [raw] = attr(html, "notify-button");
    for (const text of ["Título", "Artista", "yt3_AAAAAAA", "letra", "tradução", "2026-12-04"]) {
      expect(raw, text).not.toContain(text);
    }
    expect(Object.keys(JSON.parse(raw ?? "[]")[1]).sort()).toEqual(
      [
        "denied",
        "error",
        "install",
        "ios",
        "notify",
        "off",
        "on",
        "turningOff",
        "turningOn",
      ].sort(),
    );
  });

  it("NotifyButton: não aparece com a playlist completa nem antes de começar (modo presente)", () => {
    const complete = view({
      playlist: { ...playlist, releasedCount: 4, finished: true },
      tracks: [released(1), released(2), released(3), released(4)],
    });
    expect(attr(render(complete), "notify-button")).toEqual([]);
    const needsStart: ListenerView = {
      kind: "needs-start",
      playlist: { ...playlist, releasedCount: 0, calendarMode: "per_listener" },
      serverNow: SERVER_NOW,
    };
    expect(attr(render(needsStart), "notify-button")).toEqual([]);
  });

  it("ReportLink (T44): o slug e os textos já traduzidos, no rodapé, com os quatro motivos", () => {
    const [raw] = attr(html, "report-link");
    const [slug, labels] = JSON.parse(raw ?? "null");
    expect(slug).toBe(SLUG);
    expect(labels.open).toBe("Denunciar");
    expect(labels.reasons.map((r: { value: string }) => r.value)).toEqual([
      "copyright",
      "offensive",
      "spam",
      "other",
    ]);
    expect(Object.keys(labels).sort()).toEqual(
      [
        "cancel",
        "close",
        "count",
        "details",
        "done",
        "errors",
        "lead",
        "open",
        "reason",
        "reasonPlaceholder",
        "reasons",
        "send",
        "sending",
        "title",
      ].sort(),
    );
    const footer = html.slice(html.indexOf("<footer"));
    expect(footer).toContain("data-report-link");
    expect(html.slice(0, html.indexOf("<footer"))).not.toContain("data-report-link");
  });

  it("ReportLink: só o slug e os textos chegam ao cliente, nada das faixas", () => {
    const [raw] = attr(html, "report-link");
    for (const text of ["Título", "Artista", "yt3_AAAAAAA", "letra", "tradução", "2026-12-04"]) {
      expect(raw, text).not.toContain(text);
    }
  });

  it("ReportLink: também na tela Começar (modo presente), que é uma página pública como as outras", () => {
    const start = render({ kind: "needs-start", playlist, serverNow: SERVER_NOW });
    expect(attr(start, "report-link")).toHaveLength(1);
    expect(JSON.parse(attr(start, "report-link")[0] ?? "[]")[0]).toBe(SLUG);
  });

  it("InAppNotice: o texto do aviso, antes de tudo na página", () => {
    expect(attr(html, "in-app-notice")).toEqual([t("listener.inApp")]);
    const main = html.slice(html.indexOf("<main"));
    expect(main.indexOf("data-in-app-notice")).toBeLessThan(main.indexOf("<section"));
  });

  it("faixa liberada sem letra: LyricsTabs recebe nulos (e se esconde sozinho)", () => {
    const only = render(view({ tracks: [released(1)] }));
    const [raw] = attr(only, "lyrics-tabs");
    const [lyrics, translation, chords] = JSON.parse(raw ?? "null");
    expect([lyrics, translation, chords]).toEqual([null, null, null]);
  });

  it("sem nada liberado não há botões nem marcadores; a contagem é da faixa 1", () => {
    const none = render(
      view({
        playlist: { ...playlist, releasedCount: 0 },
        tracks: [
          {
            position: 1,
            phase: "locked",
            releaseAt: "2026-12-10T08:00:00.000Z",
            revealStartAt: "2026-12-09T08:00:00.000Z",
          },
        ],
      }),
    );
    expect(attr(none, "open-buttons")).toEqual([]);
    expect(attr(none, "heard-marker")).toEqual([]);
    expect(attr(none, "countdown")).toEqual([`2026-12-10T08:00:00.000Z|${SERVER_NOW}|{n} dias`]);
  });

  it("na tela Começar (modo presente) não há aviso de navegador nem nada de faixa", () => {
    const start = render({ kind: "needs-start", playlist, serverNow: SERVER_NOW });
    expect(attr(start, "in-app-notice")).toEqual([]);
    expect(attr(start, "open-buttons")).toEqual([]);
  });

  it("prévia do criador: sem calendário, aviso por push nem denúncia; o resto da página igual", () => {
    const preview = renderToStaticMarkup(
      createElement(ListenerScreen, { view: view(), t, locale: "pt-BR", preview: true }),
    );
    expect(attr(preview, "notify-button")).toEqual([]);
    expect(attr(preview, "report-link")).toEqual([]);
    expect(preview).not.toContain("calendario.ics");
    expect(attr(preview, "open-buttons")).toEqual(attr(html, "open-buttons"));
    expect(attr(preview, "lyrics-tabs")).toEqual(attr(html, "lyrics-tabs"));
    expect(attr(preview, "countdown")).toEqual(attr(html, "countdown"));
    // E fora da prévia, os três continuam ali.
    expect(attr(html, "notify-button")).toHaveLength(1);
    expect(attr(html, "report-link")).toHaveLength(1);
    expect(html).toContain("calendario.ics");
  });
});
