import { describe, expect, it } from "vitest";
import { buildAtom, escapeXml, feedMaxAge, type FeedTrack, type FeedView } from "./atom";

const NOW = new Date("2026-12-02T12:00:00.000Z");
const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 1);
const at = (ms: number) => new Date(ms).toISOString();

const urls = {
  feed: "https://sereno.example/p/doze-k7qx9m2p/feed.xml",
  page: "https://sereno.example/p/doze-k7qx9m2p",
};
const labels = {
  author: "Sereno",
  entryTitle: (n: string, title: string, artist: string) => `Faixa ${n} · ${title} — ${artist}`,
  youtube: "Ouvir no YouTube",
  spotify: "Ouvir no Spotify",
  epilogue: "Epílogo",
};

const released = (n: number, over: Partial<Extract<FeedTrack, { phase: "released" }>> = {}) =>
  ({
    position: n,
    phase: "released",
    releaseAt: at(T0 + (n - 1) * DAY),
    title: `Título ${n}`,
    artist: `Artista ${n}`,
    note: `Bilhete ${n}`,
    links: { youtube: { id: `yt${n}_AAAAAAA`, start: 0, music: false } },
    ...over,
  }) as const;

const closed = (n: number, phase: "locked" | "revealing" = "locked"): FeedTrack => ({
  position: n,
  phase,
  releaseAt: at(T0 + (n - 1) * DAY),
});

const feedOf = (tracks: FeedTrack[], over: Partial<FeedView["playlist"]> = {}) =>
  buildAtom(
    {
      playlist: {
        slug: "doze-k7qx9m2p",
        title: "Doze canções",
        description: "Uma por dia",
        creatorName: "Ana",
        ...over,
      },
      tracks,
    },
    urls,
    NOW,
    labels,
  );

describe("escapeXml", () => {
  it("escapa os cinco caracteres do XML", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });

  it("`]]>` nunca sai cru", () => {
    expect(escapeXml("x]]>y")).toBe("x]]&gt;y");
  });

  it("tira os caracteres que o XML 1.0 não aceita, mas mantém TAB, LF e CR", () => {
    expect(escapeXml("a\u0000b\u0007c\u001bd\u007fe￿g\t\n\r")).toBe("abcdeg\t\n\r");
  });

  it("tira surrogates soltos e mantém emoji e acentos", () => {
    expect(escapeXml("a\ud83cb\udfb5c ação 🎵")).toBe("abc ação 🎵");
  });
});

describe("buildAtom", () => {
  const xml = feedOf([released(1), released(2), closed(3, "revealing"), closed(4)]);

  it("começa pela declaração e pelo namespace do Atom", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n')).toBe(true);
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
    expect(xml.endsWith("</feed>\n")).toBe(true);
  });

  it("uma entrada por faixa liberada, da mais nova para a mais antiga, com id estável", () => {
    expect(xml.match(/<entry>/g)).toHaveLength(2);
    const ids = [...xml.matchAll(/<id>(urn:sereno:[^<]*)<\/id>/g)].map((m) => m[1]);
    expect(ids).toEqual([
      "urn:sereno:doze-k7qx9m2p",
      "urn:sereno:doze-k7qx9m2p:2",
      "urn:sereno:doze-k7qx9m2p:1",
    ]);
  });

  it("nada das faixas 3 e 4, nem um 'em breve'", () => {
    expect(xml).not.toContain("Título 3");
    expect(xml).not.toContain(":3</id>");
    expect(xml).not.toContain(":4</id>");
    expect(xml).not.toContain(at(T0 + 2 * DAY).slice(0, 19));
  });

  it("o `updated` da entrada é a liberação, e o do feed é a mais recente", () => {
    expect(xml).toContain("<updated>2026-12-02T00:00:00Z</updated>\n    <published>");
    expect(xml).toContain("  <updated>2026-12-02T00:00:00Z</updated>\n  <author>");
  });

  it("título, autor, links da playlist e da plataforma", () => {
    expect(xml).toContain("<title>Faixa 02 · Título 2 — Artista 2</title>");
    expect(xml).toContain("<author><name>Ana</name></author>");
    expect(xml).toContain(`<link rel="self" type="application/atom+xml" href="${urls.feed}"/>`);
    expect(xml).toContain(`<link rel="alternate" type="text/html" href="${urls.page}"/>`);
    expect(xml).toContain(
      '<link rel="related" href="https://www.youtube.com/watch?v=yt1_AAAAAAA"/>',
    );
  });

  it("o corpo é HTML escapado: bilhete em parágrafo e o link", () => {
    expect(xml).toContain(
      '<content type="html">&lt;p&gt;Bilhete 1&lt;/p&gt;&lt;p&gt;&lt;a href=&quot;https://www.youtube.com/watch?v=yt1_AAAAAAA&quot;&gt;Ouvir no YouTube&lt;/a&gt;&lt;/p&gt;</content>',
    );
  });

  it("YouTube Music com início e Spotify viram dois links relacionados", () => {
    const out = feedOf([
      released(1, {
        links: { youtube: { id: "yt1_AAAAAAA", start: 42, music: true }, spotify: { id: "sp1" } },
      }),
    ]);
    expect(out).toContain(
      '<link rel="related" href="https://music.youtube.com/watch?v=yt1_AAAAAAA&amp;t=42"/>',
    );
    expect(out).toContain('<link rel="related" href="https://open.spotify.com/track/sp1"/>');
  });

  it("sem bilhete e sem link, a entrada fica sem `content`", () => {
    const out = feedOf([released(1, { note: null, links: {} })]);
    expect(out).toContain("<entry>");
    expect(out).not.toContain("<content");
  });

  it("bilhete com marcação sai como texto: escapado duas vezes", () => {
    const out = feedOf([released(1, { note: "<script>alert(1)</script> & ]]>" })]);
    expect(out).not.toContain("<script>");
    expect(out).toContain(
      "&amp;lt;script&amp;gt;alert(1)&amp;lt;/script&amp;gt; &amp;amp; ]]&amp;gt;",
    );
  });

  it("sem faixa liberada: só o cabeçalho, `updated` no `now`", () => {
    const out = feedOf([closed(1), closed(2)]);
    expect(out).not.toContain("<entry>");
    expect(out).toContain("<updated>2026-12-02T12:00:00Z</updated>");
  });

  it("sem descrição não há `subtitle`; sem nome de quem criou, assina o Sereno", () => {
    const out = feedOf([], { description: null, creatorName: null });
    expect(out).not.toContain("<subtitle>");
    expect(out).toContain("<author><name>Sereno</name></author>");
  });

  it("data inválida lança erro em vez de gerar um feed inválido", () => {
    expect(() => feedOf([released(1, { releaseAt: "não é data" })])).toThrow();
  });
});

describe("feedMaxAge", () => {
  it("até a próxima liberação", () => {
    const now = new Date(T0 + DAY - 600_000); // 10 min antes da faixa 2
    expect(feedMaxAge({ tracks: [released(1), closed(2, "revealing"), closed(3)] }, now)).toBe(600);
  });

  it("nunca menos de 60 s nem mais de 1 h", () => {
    expect(feedMaxAge({ tracks: [closed(2)] }, new Date(T0 + DAY - 5_000))).toBe(60);
    expect(feedMaxAge({ tracks: [closed(1)] }, new Date(T0 - 5 * DAY))).toBe(3600);
  });

  it("frações de segundo arredondam para cima", () => {
    expect(feedMaxAge({ tracks: [closed(2)] }, new Date(T0 + DAY - 120_500))).toBe(121);
  });

  it("sem próxima liberação, 1 h", () => {
    expect(feedMaxAge({ tracks: [released(1), released(2)] }, NOW)).toBe(3600);
    expect(feedMaxAge({ tracks: [] }, NOW)).toBe(3600);
  });
});
