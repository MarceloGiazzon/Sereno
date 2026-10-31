import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_TRACK_ARTIST, MAX_TRACK_TITLE } from "../../core/limits";
import { resetEnvForTests } from "../env";
import { HttpError } from "../http/errors";
import { checkLinkAvailability, MAX_SHORT_LINK_HOPS, resolveLink, TIMEOUT_MS } from "./links";

const YT_ID = "dQw4w9WgXcQ";
const SP_ID = "4uLU6hMCjMI75M1A2tKUQC";
const YT_OEMBED = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${YT_ID}`)}&format=json`;
const SP_OEMBED = `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${SP_ID}`)}`;
const SP_PAGE = `https://open.spotify.com/track/${SP_ID}`;

// Respostas no formato das reais (consultadas em 2026-10-28).
const ytBody = {
  title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
  author_name: "Rick Astley",
  type: "video",
  thumbnail_url: `https://i.ytimg.com/vi/${YT_ID}/hqdefault.jpg`,
};
const spBody = {
  type: "rich",
  title: "Never Gonna Give You Up",
  thumbnail_url:
    "https://image-cdn-ak.spotifycdn.com/image/ab67616d00001e02255e131abc1410833be95673",
};
const spPage = `<html><head>
<meta property="og:title" content="Never Gonna Give You Up"/>
<meta property="og:description" content="Rick Astley · Whenever You Need Somebody · Song · 1987"/>
<meta name="music:musician_description" content="Rick Astley"/>
</head></html>`;

type Route = Response | Error | (() => Response | Promise<Response>);
type Call = { url: string; init: RequestInit };

let routes: Map<string, Route>;
let calls: Call[];

const json = (body: unknown, status = 200) => Response.json(body, { status });
const redirect = (location: string, status = 307) =>
  new Response(null, { status, headers: { location } });

beforeEach(() => {
  routes = new Map();
  calls = [];
  vi.stubGlobal("fetch", async (input: URL | string, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const route = routes.get(url);
    if (route === undefined) throw new Error(`fetch inesperado: ${url}`);
    if (route instanceof Error) throw route;
    return typeof route === "function" ? route() : route.clone();
  });
  vi.stubEnv("DATABASE_URL", "postgres://u:p@127.0.0.1:5432/db");
  vi.stubEnv("SPOTIFY_OG_METADATA", "1");
  vi.stubEnv("SERENO_FAKE_OEMBED", "0");
  vi.stubEnv("NODE_ENV", "test");
  resetEnvForTests();
});

afterEach(() => {
  // Toda chamada: só os hosts fixos, sempre com tempo limite, nunca seguindo redirecionamento sozinha.
  for (const { url, init } of calls) {
    expect(["www.youtube.com", "open.spotify.com", "spotify.link"]).toContain(
      new URL(url).hostname,
    );
    expect(new URL(url).protocol).toBe("https:");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(["manual", "error"]).toContain(init.redirect);
  }
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  resetEnvForTests();
});

/** O erro HTTP que `resolveLink` lança. */
async function failure(input: string): Promise<HttpError> {
  const err = await resolveLink(input).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  return err as HttpError;
}

describe("resolveLink · YouTube", () => {
  it("busca o oEmbed e separa artista e título, mantendo o início do link", async () => {
    routes.set(YT_OEMBED, json(ytBody));
    const timeout = vi.spyOn(AbortSignal, "timeout");
    expect(await resolveLink(`https://youtu.be/${YT_ID}?t=42`)).toEqual({
      platform: "youtube",
      id: YT_ID,
      start: 42,
      music: false,
      canonicalUrl: `https://www.youtube.com/watch?v=${YT_ID}&t=42`,
      title: "Never Gonna Give You Up",
      artist: "Rick Astley",
      coverUrl: ytBody.thumbnail_url,
    });
    expect(calls.map((c) => c.url)).toEqual([YT_OEMBED]);
    expect(timeout).toHaveBeenCalledWith(TIMEOUT_MS);
    expect(TIMEOUT_MS).toBe(5000);
  });

  it("YouTube Music: o link canônico fica no Music, o oEmbed é o do YouTube", async () => {
    routes.set(YT_OEMBED, json(ytBody));
    const link = await resolveLink(`https://music.youtube.com/watch?v=${YT_ID}`);
    expect(link).toMatchObject({
      music: true,
      canonicalUrl: `https://music.youtube.com/watch?v=${YT_ID}`,
    });
  });

  it.each([401, 403, 404])("oEmbed %i (privado, removido): LINK_UNREACHABLE", async (status) => {
    routes.set(YT_OEMBED, new Response("Not Found", { status }));
    const err = await failure(`https://www.youtube.com/watch?v=${YT_ID}`);
    expect([err.status, err.code]).toEqual([502, "LINK_UNREACHABLE"]);
    expect(err.message).toMatch(/privado|removido/);
  });

  it("erro do servidor, tempo esgotado ou resposta estranha: LINK_UNREACHABLE de tentar de novo", async () => {
    const cases: Route[] = [
      new Response("oops", { status: 500 }),
      json(ytBody, 500), // JSON válido, mas com erro: não serve
      new DOMException("The operation was aborted due to timeout", "TimeoutError"),
      new TypeError("fetch failed"),
      new Response("<html>não é json</html>", { status: 200 }),
      json({ author_name: "sem título" }),
    ];
    for (const route of cases) {
      routes.set(YT_OEMBED, route);
      const err = await failure(`https://www.youtube.com/watch?v=${YT_ID}`);
      expect([err.code, err.message]).toEqual([
        "LINK_UNREACHABLE",
        "O YouTube não respondeu. Tente de novo em instantes.",
      ]);
    }
  });

  it("limpa o texto de fora: controle e U+0000 saem, espaços se juntam, limites das colunas valem", async () => {
    const resolveTitle = async (title: string) => {
      routes.set(YT_OEMBED, json({ title, author_name: "y".repeat(500) }));
      return resolveLink(`https://www.youtube.com/watch?v=${YT_ID}`);
    };
    const mixed = await resolveTitle("A\u0000B\tC\n\n  D\u007f");
    expect(mixed.title).toBe("A B C D");
    expect(mixed.artist).toBe("y".repeat(MAX_TRACK_ARTIST));
    // O corte no limite cai no meio do emoji: o meio par sai junto.
    const emoji = "x".repeat(MAX_TRACK_TITLE - 1) + "🎵";
    expect((await resolveTitle(emoji)).title).toBe("x".repeat(MAX_TRACK_TITLE - 1));
    // O corte deixaria um espaço no fim.
    expect((await resolveTitle("x".repeat(MAX_TRACK_TITLE - 1) + " yy")).title).toBe(
      "x".repeat(MAX_TRACK_TITLE - 1),
    );
  });

  it("capa só com https: http, javascript: e URL longa demais viram null", async () => {
    for (const thumbnail_url of [
      "http://i.ytimg.com/a.jpg",
      "javascript:alert(1)",
      `https://i.ytimg.com/${"a".repeat(600)}`,
      "não é url",
    ]) {
      routes.set(YT_OEMBED, json({ ...ytBody, thumbnail_url }));
      expect((await resolveLink(`https://www.youtube.com/watch?v=${YT_ID}`)).coverUrl).toBeNull();
    }
    routes.set(YT_OEMBED, json({ title: "t", author_name: "a" }));
    expect((await resolveLink(`https://www.youtube.com/watch?v=${YT_ID}`)).coverUrl).toBeNull();
  });
});

describe("resolveLink · Spotify", () => {
  it("título e capa do oEmbed, artista das meta tags da página", async () => {
    routes.set(SP_OEMBED, json(spBody));
    routes.set(SP_PAGE, new Response(spPage, { status: 200 }));
    expect(await resolveLink(`https://open.spotify.com/intl-pt/track/${SP_ID}?si=abc`)).toEqual({
      platform: "spotify",
      id: SP_ID,
      start: 0,
      music: false,
      canonicalUrl: SP_PAGE,
      title: "Never Gonna Give You Up",
      artist: "Rick Astley",
      coverUrl: spBody.thumbnail_url,
    });
    const page = calls.find((c) => c.url === SP_PAGE)!;
    expect(new Headers(page.init.headers).get("user-agent")).toBe(
      "Mozilla/5.0 (compatible; SerenoBot/1.0)",
    );
  });

  it("sem music:musician_description, usa o og:description", async () => {
    routes.set(SP_OEMBED, json(spBody));
    routes.set(
      SP_PAGE,
      new Response(spPage.replace(/<meta name="music[^>]*>/, ""), { status: 200 }),
    );
    expect((await resolveLink(`spotify:track:${SP_ID}`)).artist).toBe("Rick Astley");
  });

  it("página de erro do Spotify (com as meta tags genéricas do site): artista vazio", async () => {
    routes.set(SP_OEMBED, json(spBody));
    const generic = `<meta property="og:description" content="Listen to music on Spotify"/>`;
    routes.set(SP_PAGE, new Response(generic, { status: 404 }));
    expect((await resolveLink(SP_PAGE)).artist).toBe("");
  });

  it("título do Spotify e nome do canal também saem com os espaços normalizados", async () => {
    routes.set(SP_OEMBED, json({ ...spBody, title: "Never\n\nGonna   Give" }));
    routes.set(
      SP_PAGE,
      new Response(spPage.replace(`content="Rick Astley"`, `content="Rick\tAstley "`)),
    );
    expect(await resolveLink(SP_PAGE)).toMatchObject({
      title: "Never Gonna Give",
      artist: "Rick Astley",
    });
  });

  it("com as duas tags, music:musician_description vale mais que o og:description", async () => {
    routes.set(SP_OEMBED, json(spBody));
    routes.set(
      SP_PAGE,
      new Response(spPage.replace("Rick Astley · Whenever", "Outra Pessoa · Whenever")),
    );
    expect((await resolveLink(SP_PAGE)).artist).toBe("Rick Astley");
  });

  it("meta tags ausentes, página com erro ou fora do ar: artista vazio, o resto segue", async () => {
    routes.set(SP_OEMBED, json(spBody));
    for (const page of [
      new Response("<html></html>"),
      new Response("x", { status: 500 }),
      new TypeError("fetch failed"),
    ]) {
      routes.set(SP_PAGE, page);
      const link = await resolveLink(SP_PAGE);
      expect([link.title, link.artist]).toEqual(["Never Gonna Give You Up", ""]);
    }
  });

  it("com SPOTIFY_OG_METADATA=0, nem pede a página", async () => {
    vi.stubEnv("SPOTIFY_OG_METADATA", "0");
    resetEnvForTests();
    routes.set(SP_OEMBED, json(spBody));
    expect((await resolveLink(SP_PAGE)).artist).toBe("");
    expect(calls.map((c) => c.url)).toEqual([SP_OEMBED]);
  });

  it("oEmbed 404: LINK_UNREACHABLE", async () => {
    routes.set(SP_OEMBED, new Response("", { status: 404 }));
    routes.set(SP_PAGE, new Response(spPage));
    const err = await failure(SP_PAGE);
    expect([err.code, err.message]).toEqual([
      "LINK_UNREACHABLE",
      "Esta faixa não foi encontrada no Spotify.",
    ]);
  });
});

describe("resolveLink · spotify.link", () => {
  const SHORT = "https://spotify.link/AbCdEf";

  beforeEach(() => {
    routes.set(SP_OEMBED, json(spBody));
    routes.set(SP_PAGE, new Response(spPage));
  });

  it("segue o redirecionamento (sem o fetch seguir sozinho) até a faixa", async () => {
    routes.set(SHORT, redirect(`${SP_PAGE}?si=x&context=y`));
    expect(await resolveLink(SHORT)).toMatchObject({
      platform: "spotify",
      id: SP_ID,
      title: "Never Gonna Give You Up",
    });
    expect(calls[0]).toMatchObject({ url: SHORT, init: { redirect: "manual" } });
  });

  it("aceita Location relativo e encadeado, até o limite de saltos", async () => {
    expect(MAX_SHORT_LINK_HOPS).toBe(3); // 05, "spotify.link"
    routes.set(SHORT, redirect("/Hop1", 302));
    routes.set(
      "https://spotify.link/Hop1",
      redirect(`https://open.spotify.com/track/${SP_ID}`, 301),
    );
    expect((await resolveLink(SHORT)).id).toBe(SP_ID);

    for (let i = 0; i < MAX_SHORT_LINK_HOPS; i++)
      routes.set(`https://spotify.link/L${i}`, redirect(`/L${i + 1}`));
    const err = await failure("https://spotify.link/L0");
    expect(err.code).toBe("LINK_UNSUPPORTED");
    expect(calls.filter((c) => c.url.startsWith("https://spotify.link/L"))).toHaveLength(
      MAX_SHORT_LINK_HOPS,
    );
  });

  it("redirecionamento para fora de uma faixa (a página inicial, um álbum, outro host): LINK_UNSUPPORTED sem buscar o destino", async () => {
    for (const location of [
      "https://open.spotify.com/",
      `https://open.spotify.com/album/${SP_ID}`,
      "http://169.254.169.254/latest/meta-data",
      `https://www.youtube.com/watch?v=${YT_ID}`,
      "http://[",
    ]) {
      routes.set(SHORT, redirect(location));
      expect((await failure(SHORT)).code).toBe("LINK_UNSUPPORTED");
    }
    expect(calls.every((c) => c.url === SHORT)).toBe(true);
  });

  it("link curto inexistente, sem Location ou fora do ar: LINK_UNREACHABLE", async () => {
    for (const route of [
      new Response("", { status: 404 }),
      new Response("", { status: 302 }),
      new Response("<html>"),
      // Location só vale num 3xx
      new Response("<html>", { headers: { location: SP_PAGE } }),
      new Response("", { status: 404, headers: { location: SP_PAGE } }),
    ]) {
      routes.set(SHORT, route);
      expect((await failure(SHORT)).code).toBe("LINK_UNREACHABLE");
    }
    routes.set(SHORT, new DOMException("timeout", "TimeoutError"));
    expect((await failure(SHORT)).message).toBe(
      "O Spotify não respondeu. Tente de novo em instantes.",
    );
  });
});

describe("resolveLink · entrada e modo de teste", () => {
  it("link que não é de faixa: LINK_UNSUPPORTED, sem rede", async () => {
    for (const input of [
      "",
      "https://example.com/watch?v=" + YT_ID,
      `https://open.spotify.com/album/${SP_ID}`,
      "http://localhost:5432",
    ]) {
      const err = await failure(input);
      expect([err.status, err.code]).toEqual([422, "LINK_UNSUPPORTED"]);
    }
    expect(calls).toEqual([]);
  });

  it("SERENO_FAKE_OEMBED=1: metadados fixos a partir do ID, sem rede", async () => {
    vi.stubEnv("SERENO_FAKE_OEMBED", "1");
    resetEnvForTests();
    expect(await resolveLink(`https://youtu.be/${YT_ID}`)).toMatchObject({
      title: `Faixa ${YT_ID}`,
      artist: `Artista ${YT_ID}`,
      coverUrl: null,
    });
    expect((await resolveLink(SP_PAGE)).title).toBe(`Faixa ${SP_ID}`);
    expect(calls).toEqual([]);
  });

  it("em produção, SERENO_FAKE_OEMBED é ignorado", async () => {
    vi.stubEnv("SERENO_FAKE_OEMBED", "1");
    vi.stubEnv("NODE_ENV", "production");
    resetEnvForTests();
    routes.set(YT_OEMBED, json(ytBody));
    expect((await resolveLink(`https://youtu.be/${YT_ID}`)).title).toBe("Never Gonna Give You Up");
  });
});

describe("checkLinkAvailability", () => {
  it("200 do oEmbed: ok, consultando só o endereço de oEmbed da plataforma", async () => {
    routes.set(YT_OEMBED, json(ytBody));
    routes.set(SP_OEMBED, json(spBody));
    expect(await checkLinkAvailability("youtube", YT_ID)).toBe("ok");
    expect(await checkLinkAvailability("spotify", SP_ID)).toBe("ok");
    expect(calls.map((call) => call.url)).toEqual([YT_OEMBED, SP_OEMBED]);
  });

  it("401, 403 e 404 (privado, removido, sem incorporação): broken", async () => {
    for (const status of [401, 403, 404]) {
      routes.set(YT_OEMBED, json({}, status));
      expect(await checkLinkAvailability("youtube", YT_ID), String(status)).toBe("broken");
    }
    routes.set(SP_OEMBED, json({}, 404));
    expect(await checkLinkAvailability("spotify", SP_ID)).toBe("broken");
  });

  it("erro do serviço, limite de uso, rede fora e tempo esgotado não provam nada: unreachable", async () => {
    for (const status of [400, 429, 500, 502, 503]) {
      routes.set(YT_OEMBED, json({}, status));
      expect(await checkLinkAvailability("youtube", YT_ID), String(status)).toBe("unreachable");
    }
    routes.set(YT_OEMBED, new Error("rede fora"));
    expect(await checkLinkAvailability("youtube", YT_ID)).toBe("unreachable");
    routes.set(YT_OEMBED, new DOMException("tempo esgotado", "TimeoutError"));
    expect(await checkLinkAvailability("youtube", YT_ID)).toBe("unreachable");
  });

  it("um redirecionamento não é seguido (nem vira ok): unreachable", async () => {
    routes.set(YT_OEMBED, redirect("https://evil.example/"));
    expect(await checkLinkAvailability("youtube", YT_ID)).toBe("unreachable");
  });

  it("com SERENO_FAKE_OEMBED não sai para a rede", async () => {
    vi.stubEnv("SERENO_FAKE_OEMBED", "1");
    resetEnvForTests();
    expect(await checkLinkAvailability("youtube", YT_ID)).toBe("ok");
    expect(calls).toEqual([]);
  });
});
