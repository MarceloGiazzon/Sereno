import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { buildAtom, feedMaxAge } from "@/core/feed/atom";
import { createT } from "@/i18n";
import { DAY, HOUR, T0, expectNoSpoilerOf, secrets, view } from "@/server/test/listener-views";
import { childrenNamed, parseXml } from "@/server/test/xml";

// O feed montado da `ListenerView` de verdade, com as marcas `SEGREDO_*` dos testes do ouvinte.

const t = createT("pt-BR");
const labels = {
  author: t("app.name"),
  entryTitle: (n: string, title: string, artist: string) =>
    t("feed.entryTitle", { n, title, artist }),
  youtube: t("feed.youtube"),
  spotify: t("feed.spotify"),
  epilogue: t("feed.epilogue"),
};
const urls = {
  feed: "https://sereno.example/p/doze-cancoes-k7qx9m2p/feed.xml",
  page: "https://sereno.example/p/doze-cancoes-k7qx9m2p",
};

function feedOf(v: ReturnType<typeof view>) {
  const tracks = v.kind === "ready" ? v.tracks : [];
  return buildAtom({ playlist: v.playlist, tracks }, urls, new Date(v.serverNow), labels);
}

describe("feed da playlist com as faixas 1 e 2 liberadas", () => {
  const xml = feedOf(view(5, T0 + DAY + 12 * HOUR, { chords: true }));
  const feed = parseXml(xml);
  const entries = childrenNamed(feed, "entry");

  it("é XML bem formado, com uma entrada por faixa liberada", () => {
    expect(feed.name).toBe("feed");
    expect(entries.map((e) => childrenNamed(e, "id")[0]!.text)).toEqual([
      "urn:sereno:doze-cancoes-k7qx9m2p:2",
      "urn:sereno:doze-cancoes-k7qx9m2p:1",
    ]);
  });

  it("cada entrada traz título, artista, bilhete e os links da faixa", () => {
    const first = entries[1]!;
    expect(childrenNamed(first, "title")[0]!.text).toBe(
      "Faixa 01 · SEGREDO_TITULO_1 — SEGREDO_ARTISTA_1",
    );
    const html = childrenNamed(first, "content")[0]!.text;
    expect(html).toContain(`<p>${secrets(1).note}</p>`);
    expect(html).toContain('href="https://www.youtube.com/watch?v=yt1_AAAAAAA"');
    expect(html).toContain('href="https://open.spotify.com/track/SEGREDO_SPOTIFY_1"');
    expect(childrenNamed(first, "updated")[0]!.text).toBe("2026-12-01T00:00:00Z");
  });

  it("nada das faixas 3, 4 e 5: nem a que está em revelação", () => {
    for (const n of [3, 4, 5]) expectNoSpoilerOf(xml, n);
    expect(xml).not.toContain("SEGREDO_BILHETE_3");
  });

  it("letra, tradução e cifra ficam no encarte, não no feed", () => {
    expect(xml).not.toContain("SEGREDO_LETRA_1");
    expect(xml).not.toContain("SEGREDO_CIFRA_1");
  });

  it("nada de dado interno: nem id de faixa, nem de playlist, nem token", () => {
    expect(xml).not.toContain("TRACK_UUID");
    expect(xml).not.toContain("PLAYLIST_UUID");
    expect(xml).not.toContain("EDIT_TOKEN");
  });
});

describe("feed no modo presente", () => {
  it("sem início (o leitor de feed não tem cookie): só o cabeçalho", () => {
    const xml = feedOf(view(3, T0 + 10 * DAY, { playlist: { calendarMode: "per_listener" } }));
    expect(childrenNamed(parseXml(xml), "entry")).toEqual([]);
    expect(xml).not.toContain("SEGREDO");
  });
});

describe("feed: o texto de quem cria nunca quebra o XML", () => {
  const hostile = fc.string({ unit: "binary", maxLength: 80 });

  it("propriedade: bilhete, título e descrição quaisquer voltam iguais (menos o que o XML não aceita)", () => {
    // O que o XML 1.0 aceita; o resto o feed tira.
    const keep = (s: string) =>
      [...s]
        .filter((ch) => {
          const c = ch.codePointAt(0)!;
          return (
            c === 0x09 ||
            c === 0x0a ||
            c === 0x0d ||
            (c >= 0x20 && c <= 0xd7ff && c !== 0x7f) ||
            (c >= 0xe000 && c <= 0xfffd) ||
            c >= 0x10000
          );
        })
        .join("");
    fc.assert(
      fc.property(hostile, hostile, (title, description) => {
        const v = view(2, T0 + HOUR, {
          playlist: { title, description: description || null },
          note: `${title}]]><x>&amp;\u0000\u0008`,
        });
        const feed = parseXml(feedOf(v));
        expect(childrenNamed(feed, "title")[0]?.text ?? "").toBe(keep(title));
        if (description) {
          expect(childrenNamed(feed, "subtitle")[0]!.text).toBe(keep(description));
        }
        // A entrada da faixa 1 é HTML dentro do XML: o leitor desfaz o XML e acha o HTML escapado.
        const html = childrenNamed(childrenNamed(feed, "entry")[0]!, "content")[0]!.text;
        expect(html).not.toContain("<x>");
        expect(html).toContain("]]&gt;&lt;x&gt;&amp;amp;");
      }),
      { numRuns: 300 },
    );
  });
});

describe("feed: varredura de vazamento", () => {
  it("propriedade: para qualquer `now` e modo, só faixa liberada aparece", () => {
    const scenario = fc.record({
      count: fc.integer({ min: 1, max: 8 }),
      nowOffset: fc.integer({ min: -3 * DAY, max: 10 * DAY }),
      perListener: fc.boolean(),
      startedOffset: fc.option(fc.integer({ min: -2 * DAY, max: 5 * DAY }), { nil: undefined }),
    });
    fc.assert(
      fc.property(scenario, (s) => {
        const v = view(s.count, T0 + s.nowOffset, {
          playlist: { calendarMode: s.perListener ? "per_listener" : "fixed" },
          ...(s.startedOffset === undefined ? {} : { started: new Date(T0 + s.startedOffset) }),
        });
        const xml = feedOf(v);
        const entries = childrenNamed(parseXml(xml), "entry");
        const released = v.kind === "ready" ? v.tracks.filter((x) => x.phase === "released") : [];
        expect(entries).toHaveLength(released.length);
        for (let n = 1; n <= s.count; n++) {
          if (released.some((track) => track.position === n)) {
            expect(xml).toContain(secrets(n).title);
          } else {
            expectNoSpoilerOf(xml, n);
            expect(xml).not.toContain(`:${n}</id>`);
          }
        }
      }),
      { numRuns: 400 },
    );
  });
});

describe("feed: o epílogo (T76)", () => {
  const EPILOGO = "SEGREDO_EPILOGO <b>obrigado</b>";
  const epilogueAt = T0 + 3 * DAY;
  const withEpilogue = (now: number) => view(3, now, { playlist: { epilogue: EPILOGO } });
  const feedWith = (v: ReturnType<typeof view>) =>
    buildAtom(
      v.kind === "ready"
        ? { playlist: v.playlist, tracks: v.tracks, epilogue: v.epilogue }
        : { playlist: v.playlist, tracks: [] },
      urls,
      new Date(v.serverNow),
      labels,
    );

  it("antes da hora não há entrada nem texto; o cache vai até ele", () => {
    const v = withEpilogue(epilogueAt - 600_000);
    const xml = feedWith(v);
    expect(xml).not.toContain("SEGREDO_EPILOGO");
    expect(xml).not.toContain(":epilogo</id>");
    if (v.kind !== "ready") throw new Error("esperava ready");
    expect(feedMaxAge(v, new Date(v.serverNow))).toBe(600);
  });

  it("na hora: uma entrada no topo, com o texto escapado, e o feed atualizado", () => {
    const xml = feedWith(withEpilogue(epilogueAt));
    const feed = parseXml(xml);
    const entries = childrenNamed(feed, "entry");
    expect(childrenNamed(entries[0]!, "id")[0]!.text).toBe(
      "urn:sereno:doze-cancoes-k7qx9m2p:epilogo",
    );
    expect(childrenNamed(entries[0]!, "title")[0]!.text).toBe("Epílogo");
    expect(childrenNamed(entries[0]!, "content")[0]!.text).toBe(
      "<p>SEGREDO_EPILOGO &lt;b&gt;obrigado&lt;/b&gt;</p>",
    );
    expect(childrenNamed(feed, "updated")[0]!.text).toBe("2026-12-04T00:00:00Z");
    expect(entries).toHaveLength(4);
  });
});
