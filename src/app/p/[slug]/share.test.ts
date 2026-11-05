import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import type { ListenerTrack, ListenerView, PublicPlaylist } from "@/server/views/listener";
import { coveredCodePoints } from "./og-glyphs";
import { OgCard, ogCardText, playlistForCard, shareMetadata, type OgCardText } from "./share";

const t = createT("pt-BR");

const fonts = {
  serif: readFileSync(join(process.cwd(), "assets/fonts/NotoSerif-Regular.ttf")),
  sans: readFileSync(join(process.cwd(), "assets/fonts/NotoSans-Regular.ttf")),
};
const coverage = { serif: coveredCodePoints(fonts.serif), sans: coveredCodePoints(fonts.sans) };

const playlist: PublicPlaylist = {
  slug: "advento-k7qx9m2p",
  title: "Advento",
  description: "Uma por dia até o Natal",
  creatorName: "Ana",
  trackCount: 3,
  releasedCount: 1,
  calendarMode: "fixed",
  timezone: "America/Sao_Paulo",
  releaseTime: "08:00",
  finished: false,
  theme: "sereno",
};

// Nem a faixa já liberada pode aparecer no compartilhamento: quem vê o card ainda não abriu a playlist.
const SECRETS = [
  "Faixa Secreta",
  "Artista Secreto",
  "ytSECRET123",
  "spSECRET456",
  "capa-secreta",
  "bilhete secreto",
];
const released: ListenerTrack = {
  position: 1,
  phase: "released",
  releaseAt: "2026-12-01T11:00:00.000Z",
  title: "Faixa Secreta",
  artist: "Artista Secreto",
  coverUrl: "https://i.ytimg.com/vi/capa-secreta/hq.jpg",
  links: { youtube: { id: "ytSECRET123", start: 0, music: false }, spotify: { id: "spSECRET456" } },
  note: "bilhete secreto",
  lyrics: null,
  translation: null,
  chords: null,
};
const view: ListenerView = {
  kind: "ready",
  playlist,
  serverNow: "2026-12-01T12:00:00.000Z",
  repliesOpen: false,
  tracks: [
    released,
    { position: 2, phase: "revealing", releaseAt: "2026-12-02T11:00:00.000Z", reveal: null },
    {
      position: 3,
      phase: "locked",
      releaseAt: "2026-12-03T11:00:00.000Z",
      revealStartAt: "2026-12-02T11:00:00.000Z",
    },
  ],
};

const cardHtml = (text: OgCardText) => renderToStaticMarkup(createElement(OgCard, { text }));

describe("shareMetadata", () => {
  it("mostra a playlist e nenhuma faixa", () => {
    const metadata = shareMetadata(view, t);
    expect(metadata).toMatchObject({
      title: "Advento",
      description: "Uma por dia até o Natal",
      openGraph: { type: "website", siteName: "Sereno", title: "Advento" },
      twitter: { card: "summary_large_image" },
    });
    const json = JSON.stringify(metadata);
    for (const secret of SECRETS) expect(json).not.toContain(secret);
  });

  it("fica fora dos buscadores em todos os casos", () => {
    for (const result of [view, { kind: "gone" } as const, { kind: "not-found" } as const]) {
      expect(shareMetadata(result, t).robots).toEqual({ index: false });
    }
  });

  it("sem descrição, usa o slogan; no modo presente sem início, a mesma playlist", () => {
    const needsStart: ListenerView = {
      kind: "needs-start",
      playlist: { ...playlist, description: null, calendarMode: "per_listener" },
      serverNow: view.serverNow,
    };
    expect(shareMetadata(needsStart, t)).toMatchObject({
      title: "Advento",
      description: t("app.tagline"),
    });
  });

  it("anuncia o feed Atom no calendário fixo, sem token na URL", () => {
    expect(shareMetadata(view, t).alternates).toEqual({
      types: {
        "application/atom+xml": [
          { url: "/p/advento-k7qx9m2p/feed.xml", title: "Feed de “Advento”" },
        ],
      },
    });
  });

  it("no modo presente não anuncia o feed: o leitor não tem o cookie, sairia sempre vazio", () => {
    const present = { ...playlist, calendarMode: "per_listener" } as const;
    const ready: ListenerView = { ...view, playlist: present };
    const needsStart: ListenerView = {
      kind: "needs-start",
      playlist: present,
      serverNow: view.serverNow,
    };
    expect(shareMetadata(ready, t).alternates).toBeUndefined();
    expect(shareMetadata(needsStart, t).alternates).toBeUndefined();
    expect(shareMetadata({ kind: "gone" }, t).alternates).toBeUndefined();
  });

  it("removida: só o aviso; inexistente: nada além da base", () => {
    expect(shareMetadata({ kind: "gone" }, t)).toMatchObject({ title: t("listener.gone") });
    expect(shareMetadata({ kind: "not-found" }, t)).toEqual({ robots: { index: false } });
  });

  it("só para convidados: genérico, sem título, descrição, imagem nem feed (T127)", () => {
    for (const result of [
      { kind: "invite-only" },
      { kind: "forbidden", previewPath: null },
    ] as const) {
      const metadata = shareMetadata(result, t);
      expect(metadata).toEqual({ robots: { index: false }, title: "Uma playlist no Sereno" });
      expect(metadata.openGraph).toBeUndefined();
      expect(metadata.alternates).toBeUndefined();
    }
  });

  it("pausada: só o aviso, sem título, descrição, imagem nem feed (T126)", () => {
    const metadata = shareMetadata({ kind: "paused", title: "Advento" }, t);
    expect(metadata).toEqual({ robots: { index: false }, title: t("listener.paused") });
    expect(JSON.stringify(metadata)).not.toContain("Advento");
  });
});

describe("playlistForCard (T126)", () => {
  it("a playlist de uma página inteira, e nada para removida, pausada ou inexistente", () => {
    expect(playlistForCard(view)).toBe(view.playlist);
    expect(playlistForCard({ kind: "needs-start", playlist, serverNow: view.serverNow })).toBe(
      playlist,
    );
    expect(playlistForCard({ kind: "gone" })).toBeNull();
    expect(playlistForCard({ kind: "paused", title: "Advento" })).toBeNull();
    expect(playlistForCard({ kind: "not-found" })).toBeNull();
    expect(playlistForCard({ kind: "invite-only" })).toBeNull();
    expect(playlistForCard({ kind: "forbidden", previewPath: "/e/x/previa" })).toBeNull();
  });
});

describe("ogCardText e OgCard", () => {
  it("título, quem criou e o slogan, sem nenhuma faixa", () => {
    const text = ogCardText(view.playlist, t, coverage);
    expect(text).toEqual({
      brand: "sereno",
      title: "Advento",
      byline: "Uma playlist de Ana",
      tagline: "Uma música por dia.",
    });
    const html = cardHtml(text);
    expect(html).toContain("Advento");
    expect(html).toContain("Uma playlist de Ana");
    for (const secret of SECRETS) expect(html).not.toContain(secret);
  });

  it("sem quem criou, sem a linha; removida, só a marca", () => {
    expect(ogCardText({ ...playlist, creatorName: null }, t, coverage).byline).toBeNull();
    expect(ogCardText(null, t, coverage)).toEqual({
      brand: "sereno",
      title: "Sereno",
      byline: null,
      tagline: "Uma música por dia.",
    });
  });

  it("tira o que as fontes não desenham; o que sobra vazio vira a marca ou some", () => {
    const text = ogCardText(
      { ...playlist, title: "🎄 Natal 音楽 ❤️", creatorName: "🎅" },
      t,
      coverage,
    );
    expect(text.title).toBe("Natal");
    expect(text.byline).toBeNull();
    expect(ogCardText({ ...playlist, title: "音楽" }, t, coverage).title).toBe("Sereno");
  });
});

describe("a imagem não busca nada na rede", () => {
  afterEach(() => vi.restoreAllMocks());

  const render = async (text: OgCardText) => {
    const response = new ImageResponse(createElement(OgCard, { text }), {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Serif", data: fonts.serif, weight: 400, style: "normal" },
        { name: "Sans", data: fonts.sans, weight: 400, style: "normal" },
      ],
    });
    return new Uint8Array(await response.arrayBuffer());
  };

  // O `next/og` carrega o próprio WASM por `fetch` de uma URL `data:`, que não sai da máquina.
  // Só o resto conta como rede, e é recusado.
  const blockNetwork = () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const realFetch = globalThis.fetch;
    const network: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith("data:")) return realFetch(input, init);
      network.push(url);
      return Promise.reject(new Error("rede bloqueada no teste"));
    });
    return network;
  };

  const NASTY = { ...playlist, title: "Natal 🎄 音楽 ❤️ ©", creatorName: "Ana 🎅 Ñandú" };

  it("com o texto filtrado, desenha o PNG sem nenhum fetch", async () => {
    const network = blockNetwork();
    const png = await render(ogCardText(NASTY, t, coverage));
    expect(network).toEqual([]);
    expect([...png.slice(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  }, 20_000);

  it("controle: o mesmo texto sem filtro faria o fetch (é o que o filtro evita)", async () => {
    const network = blockNetwork();
    const unfiltered = { brand: "sereno", title: NASTY.title, byline: null, tagline: "x" };
    await render(unfiltered).catch(() => undefined);
    expect(network.some((url) => /fonts\.googleapis\.com|cdn\.jsdelivr\.net/.test(url))).toBe(true);
  }, 20_000);
});
