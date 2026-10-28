import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { guessFromYouTube, parseSpotifyOgDescription, readMetaTags } from "./metadata";

describe("guessFromYouTube", () => {
  it.each([
    [
      "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
      "Rick Astley",
      { artist: "Rick Astley", title: "Never Gonna Give You Up" },
    ],
    ["Garota de Ipanema", "Tom Jobim - Topic", { artist: "Tom Jobim", title: "Garota de Ipanema" }],
    ["Artista – Música [Videoclipe Oficial]", "x", { artist: "Artista", title: "Música" }],
    ["Só o título", "CanalVEVO", { artist: "Canal", title: "Só o título" }],
  ])("%j (canal %j)", (rawTitle, channel, expected) => {
    expect(guessFromYouTube(rawTitle, channel)).toEqual(expected);
  });

  it.each([
    ["Queen - Bohemian Rhapsody (Official Video Remastered 2011)", "Queen", "Bohemian Rhapsody"],
    ["Queen — Bohemian Rhapsody [HD]", "Queen", "Bohemian Rhapsody"],
    ["Queen | Bohemian Rhapsody (Lyrics)", "Queen", "Bohemian Rhapsody"],
    ["Queen - Bohemian Rhapsody (Lyric Video)", "Queen", "Bohemian Rhapsody"],
    ["Caetano Veloso - Sampa (Vídeo Oficial)", "Caetano", "Sampa"],
    ["Caetano Veloso - Sampa (Áudio Oficial)", "Caetano", "Sampa"],
    ["Caetano Veloso - Sampa (Clipe Oficial)", "Caetano", "Sampa"],
    ["Artist - Song (Official Audio) feat. Someone", "Artist", "Song feat. Someone"],
  ])("limpa o ruído de %j", (rawTitle, channel, title) => {
    expect(guessFromYouTube(rawTitle, channel).title).toBe(title);
  });

  it("não mexe em parênteses que fazem parte do nome", () => {
    expect(guessFromYouTube("Artista - Música (ao vivo no Rio)", "Artista")).toEqual({
      artist: "Artista",
      title: "Música (ao vivo no Rio)",
    });
  });

  it("só o primeiro separador divide artista e título", () => {
    expect(guessFromYouTube("AC/DC - Back In Black - Live", "x")).toEqual({
      artist: "AC/DC",
      title: "Back In Black - Live",
    });
  });

  it("hífen sem espaços não é separador", () => {
    expect(guessFromYouTube("Jean-Michel Jarre", "Canal")).toEqual({
      artist: "Canal",
      title: "Jean-Michel Jarre",
    });
  });

  it("se só sobra o ruído, o título fica vazio (quem chama decide o que fazer)", () => {
    expect(guessFromYouTube("(Official Video)", "Canal")).toEqual({ artist: "Canal", title: "" });
  });

  it("não demora com textos enormes vindos da rede", () => {
    const started = performance.now();
    guessFromYouTube(`a${" ".repeat(40_000)}b`, " ".repeat(40_000));
    guessFromYouTube("(official video".repeat(4_000), "x");
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("nunca lança e nunca devolve espaços nas pontas", () => {
    fc.assert(
      fc.property(
        fc.string({ unit: "binary", maxLength: 400 }),
        fc.string({ unit: "binary", maxLength: 100 }),
        (title, channel) => {
          const result = guessFromYouTube(title, channel);
          expect(result.title).toBe(result.title.trim());
          expect(result.artist).toBe(result.artist.trim());
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe("parseSpotifyOgDescription", () => {
  it("separa artista e álbum", () => {
    expect(
      parseSpotifyOgDescription("Rick Astley · Whenever You Need Somebody · Song · 1987"),
    ).toEqual({ artist: "Rick Astley", album: "Whenever You Need Somebody" });
  });

  it.each([[null], [undefined], [""], ["   "], ["·"]])("%j → sem dados", (input) => {
    expect(parseSpotifyOgDescription(input)).toEqual({});
  });

  it("só o artista, quando não há mais nada", () => {
    expect(parseSpotifyOgDescription("Rick Astley")).toEqual({
      artist: "Rick Astley",
      album: undefined,
    });
  });
});

describe("readMetaTags", () => {
  const OG = "Rick Astley · Whenever You Need Somebody · Song · 1987";

  it("lê o HTML de exemplo do Spotify", () => {
    const html = `<head><meta property="og:description" content="${OG}"/></head>`;
    expect(readMetaTags(html, ["og:description"])).toEqual({ "og:description": OG });
  });

  it("só devolve os nomes pedidos", () => {
    const html = `<meta property="og:title" content="Never Gonna Give You Up"/>
      <meta property="og:description" content="${OG}"/>
      <meta name="twitter:card" content="summary"/>`;
    expect(readMetaTags(html, ["og:title", "twitter:card"])).toEqual({
      "og:title": "Never Gonna Give You Up",
      "twitter:card": "summary",
    });
  });

  it("lê property ou name, em qualquer ordem dos atributos, com aspas duplas ou simples", () => {
    const html = [
      `<meta content="um" property="a"/>`,
      `<meta name="b" content="dois">`,
      `<meta property='c' content='três'/>`,
      `<meta  data-x="1"  content = "quatro"  name = "d" />`,
      `<META PROPERTY="e" CONTENT="cinco">`,
    ].join("\n");
    expect(readMetaTags(html, ["a", "b", "c", "d", "e"])).toEqual({
      a: "um",
      b: "dois",
      c: "três",
      d: "quatro",
      e: "cinco",
    });
  });

  it("a primeira ocorrência vence", () => {
    const html = `<meta property="a" content="primeira"/><meta property="a" content="segunda"/>`;
    expect(readMetaTags(html, ["a"])).toEqual({ a: "primeira" });
  });

  it("um '>' dentro do conteúdo não encerra a tag", () => {
    const html = `<meta property="a" content="1 > 0 e 2 &lt; 3"/><meta property="b" content="ok"/>`;
    expect(readMetaTags(html, ["a", "b"])).toEqual({ a: "1 > 0 e 2 < 3", b: "ok" });
  });

  it("ignora tags sem content, sem nome ou que não são <meta>", () => {
    const html = `<meta property="a"/><meta content="x"/><metadata property="a" content="y"/>`;
    expect(readMetaTags(html, ["a"])).toEqual({});
  });

  it("conteúdo vazio é um valor válido", () => {
    expect(readMetaTags(`<meta property="a" content="">`, ["a"])).toEqual({ a: "" });
  });

  it("HTML sem meta, ou vazio, não devolve nada", () => {
    expect(readMetaTags("", ["a"])).toEqual({});
    expect(readMetaTags("<html><body>oi</body></html>", ["a"])).toEqual({});
  });

  describe("entidades", () => {
    const decoded = (content: string) =>
      readMetaTags(`<meta property="a" content="${content}"/>`, ["a"]).a;

    it.each([
      ["Guns N&#x27; Roses", "Guns N' Roses"],
      ["Guns N&#39; Roses", "Guns N' Roses"],
      ["Rock &amp; Roll", "Rock & Roll"],
      ["&quot;Aspas&quot;", '"Aspas"'],
      ["&lt;b&gt;", "<b>"],
      ["Don&#8217;t", "Don’t"],
      ["Beyonc&#xE9;", "Beyoncé"],
      ["&#x1F3B5;", "🎵"],
    ])("%j → %j", (input, expected) => {
      expect(decoded(input)).toBe(expected);
    });

    it("decodifica uma vez só: &amp;quot; vira &quot;, não aspas", () => {
      expect(decoded("&amp;quot;")).toBe("&quot;");
      expect(decoded("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
      expect(decoded("&amp;amp;")).toBe("&amp;");
    });

    it("entidades inválidas ou desconhecidas ficam como estão", () => {
      for (const input of ["&#0;", "&#xD800;", "&#99999999;", "&nbsp;", "&amp", "& amp;"]) {
        expect(decoded(input), input).toBe(input);
      }
    });
  });

  it("nunca lança, qualquer que seja o HTML", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 300 }), (html) => {
        expect(() => readMetaTags(html, ["og:description"])).not.toThrow();
      }),
      { numRuns: 300 },
    );
  });
});
