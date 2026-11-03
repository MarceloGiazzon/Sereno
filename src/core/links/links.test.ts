import fc from "fast-check";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_START_SECONDS, parseMusicLink, parseStartTime, spotifyUrl, youtubeUrl } from "./parse";
import { appleDevice, detectOS, isInAppBrowser, openTargets, type TrackLinks } from "./targets";

const YT = "dQw4w9WgXcQ";
const SP = "4uLU6hMCjMI75M1A2tKUQC";

const yt = (over: Partial<NonNullable<TrackLinks["youtube"]>> = {}) => ({
  youtube: { id: YT, start: 0, music: false, ...over },
});

describe("parseMusicLink: YouTube", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${YT}`, { id: YT, start: 0, music: false }],
    [`https://youtu.be/${YT}?si=abc&t=42`, { id: YT, start: 42, music: false }],
    [`youtu.be/${YT}`, { id: YT, start: 0, music: false }],
    [`https://m.youtube.com/watch?v=${YT}&t=1m30s`, { id: YT, start: 90, music: false }],
    [`https://music.youtube.com/watch?v=${YT}&list=RD`, { id: YT, start: 0, music: true }],
    [`https://www.youtube.com/shorts/${YT}`, { id: YT, start: 0, music: false }],
    [`https://www.youtube.com/live/${YT}`, { id: YT, start: 0, music: false }],
    [`https://www.youtube.com/embed/${YT}`, { id: YT, start: 0, music: false }],
    [`  https://www.youtube.com/watch?v=${YT}  `, { id: YT, start: 0, music: false }],
    [`HTTPS://WWW.YOUTUBE.COM/watch?v=${YT}`, { id: YT, start: 0, music: false }],
    [`http://youtube.com/watch?v=${YT}&start=15`, { id: YT, start: 15, music: false }],
    [`https://www.youtube.com/watch?v=${YT}&t=1h2m3s`, { id: YT, start: 3723, music: false }],
    [`https://www.youtube.com/watch?v=${YT}&feature=share&t=7`, { id: YT, start: 7, music: false }],
  ])("%s", (input, expected) => {
    expect(parseMusicLink(input)).toEqual({ platform: "youtube", ...expected });
  });

  it.each([
    "https://www.youtube.com/watch?v=curto",
    `https://www.youtube.com/watch?v=${YT.slice(0, 10)}`, // um caractere a menos
    "https://www.youtube.com/watch?v=",
    "https://www.youtube.com/watch",
    `https://www.youtube.com/watch/?v=${YT}`,
    `https://www.youtube.com/watch?v=${YT}x`,
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/",
    `https://youtu.be/`,
    `https://www.youtube.com/watch?v=${"a".repeat(10)}!`,
  ])("rejeita %s", (input) => {
    expect(parseMusicLink(input)).toBeNull();
  });
});

describe("parseMusicLink: Spotify", () => {
  it.each([
    [`https://open.spotify.com/track/${SP}?si=x`],
    [`https://open.spotify.com/intl-pt/track/${SP}`],
    [`https://open.spotify.com/embed/track/${SP}`],
    [`spotify:track:${SP}`],
    [`open.spotify.com/track/${SP}`],
  ])("%s", (input) => {
    expect(parseMusicLink(input)).toEqual({ platform: "spotify", id: SP });
  });

  it("spotify.link pede resolução de rede", () => {
    expect(parseMusicLink("https://spotify.link/AbCdEf")).toEqual({
      platform: "spotify",
      id: null,
      needsResolve: true,
      shortUrl: "https://spotify.link/AbCdEf",
    });
  });

  it.each([
    `https://open.spotify.com/album/${SP}`,
    `https://open.spotify.com/playlist/${SP}`,
    "https://open.spotify.com/track/curto",
    `https://open.spotify.com/track/${SP.slice(0, 21)}`, // um caractere a menos
    `https://open.spotify.com/track/${SP}x`,
    "https://open.spotify.com/track/",
    "https://spotify.link/",
    "spotify:track:curto",
    `spotify:track:${SP.slice(0, 21)}`,
    `spotify:track:${SP}x`,
    `spotify:album:${SP}`,
  ])("rejeita %s", (input) => {
    expect(parseMusicLink(input)).toBeNull();
  });
});

describe("parseMusicLink: o que não é link de música", () => {
  it.each([
    "https://vimeo.com/123",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "ftp://youtu.be/dQw4w9WgXcQ",
    "mailto:alguem@example.com",
    "texto qualquer",
    "",
    "   ",
    "x".repeat(600),
    `https://www.youtube.com/watch?v=${YT}&${"a=b&".repeat(150)}`,
  ])("%j → null", (input) => {
    expect(parseMusicLink(input)).toBeNull();
  });

  it("não se deixa enganar por hosts parecidos", () => {
    for (const input of [
      `https://youtube.com.evil.com/watch?v=${YT}`,
      `https://evilyoutube.com/watch?v=${YT}`,
      `https://notyoutu.be/${YT}`,
      `https://evil.com/youtube.com/watch?v=${YT}`,
      `https://youtube.com@evil.com/watch?v=${YT}`,
      `https://evil.com/?u=https://youtu.be/${YT}`,
      `https://open.spotify.com.evil.com/track/${SP}`,
      `https://youtube.com./watch?v=${YT}`,
    ]) {
      expect(parseMusicLink(input), input).toBeNull();
    }
  });

  it("nunca lança, qualquer que seja a entrada", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary", maxLength: 200 }), (input) => {
        expect(() => parseMusicLink(input)).not.toThrow();
      }),
      { numRuns: 500 },
    );
  });
});

describe("parseStartTime", () => {
  it.each([
    ["90", 90],
    ["0", 0],
    ["1m30s", 90],
    ["1h2m3s", 3723],
    ["2h", 7200],
    ["45s", 45],
    ["3m", 180],
    [null, 0],
    ["", 0],
    ["abc", 0],
    ["1x", 0],
    ["-5", 0],
    ["1.5", 0],
    ["m", 0],
    [String(MAX_START_SECONDS), MAX_START_SECONDS],
    [String(MAX_START_SECONDS + 1), 0],
    ["99999999999", 0], // não cabe na coluna integer do banco
    ["9".repeat(400), 0],
    ["200h", 0],
  ])("%j → %d", (input, expected) => {
    expect(parseStartTime(input)).toBe(expected);
  });

  it("um link com início absurdo ainda é um link válido, só que começando do zero", () => {
    expect(parseMusicLink(`https://youtu.be/${YT}?t=99999999999`)).toEqual({
      platform: "youtube",
      id: YT,
      music: false,
      start: 0,
    });
  });

  it("o resultado sempre cabe no integer do Postgres", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (t) => {
        const seconds = parseStartTime(t);
        expect(Number.isInteger(seconds)).toBe(true);
        expect(seconds).toBeGreaterThanOrEqual(0);
        expect(seconds).toBeLessThanOrEqual(MAX_START_SECONDS);
      }),
      { numRuns: 500 },
    );
  });
});

describe("youtubeUrl e spotifyUrl", () => {
  it("montam as URLs canônicas", () => {
    expect(youtubeUrl(YT)).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(youtubeUrl(YT, 42)).toBe(`https://www.youtube.com/watch?v=${YT}&t=42`);
    expect(youtubeUrl(YT, 0, true)).toBe(`https://music.youtube.com/watch?v=${YT}`);
    expect(spotifyUrl(SP)).toBe(`https://open.spotify.com/track/${SP}`);
  });

  it("o que montamos é o que lemos de volta", () => {
    const id = fc.stringMatching(/^[A-Za-z0-9_-]{11}$/);
    fc.assert(
      fc.property(
        id,
        fc.integer({ min: 0, max: MAX_START_SECONDS }),
        fc.boolean(),
        (v, start, music) => {
          expect(parseMusicLink(youtubeUrl(v, start, music))).toEqual({
            platform: "youtube",
            id: v,
            start,
            music,
          });
        },
      ),
      { numRuns: 300 },
    );
    const spotifyId = fc.stringMatching(/^[A-Za-z0-9]{22}$/);
    fc.assert(
      fc.property(spotifyId, (v) => {
        expect(parseMusicLink(spotifyUrl(v))).toEqual({ platform: "spotify", id: v });
      }),
      { numRuns: 300 },
    );
  });
});

describe("openTargets: YouTube", () => {
  const androidIntent =
    `intent://www.youtube.com/watch?v=${YT}#Intent;scheme=https;package=com.google.android.youtube;` +
    `S.browser_fallback_url=${encodeURIComponent(`https://www.youtube.com/watch?v=${YT}`)};end`;

  it("android: app por intent, navegador por https e Brave por intent", () => {
    const { buttons } = openTargets(yt(), "android", { inBrave: false });
    expect(buttons.map((b) => b.kind)).toEqual(["youtube-app", "youtube-browser", "brave"]);
    expect(buttons[0]!.href).toBe(androidIntent);
    expect(buttons[1]!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(buttons[2]!.href).toContain("package=com.brave.browser");
    expect(buttons.map((b) => b.primary)).toEqual([true, true, false]);
  });

  it("android dentro do Brave: sem botão Brave", () => {
    const { buttons } = openTargets(yt(), "android", { inBrave: true });
    expect(buttons.map((b) => b.kind)).toEqual(["youtube-app", "youtube-browser"]);
  });

  it("ios: esquema youtube://, sem Brave", () => {
    const { buttons } = openTargets(yt(), "ios", { inBrave: false });
    expect(buttons.map((b) => b.kind)).toEqual(["youtube-app", "youtube-browser"]);
    expect(buttons[0]!.href).toBe(`youtube://www.youtube.com/watch?v=${YT}`);
    expect(buttons[1]!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
  });

  it("ios com YouTube Music: https do music e, no navegador, o YouTube comum", () => {
    const { buttons } = openTargets(yt({ music: true }), "ios", { inBrave: false });
    expect(buttons[0]!.href).toBe(`https://music.youtube.com/watch?v=${YT}`);
    expect(buttons[0]!.labelKey).toBe("open.ytMusicApp");
    expect(buttons[1]!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
  });

  it("android com YouTube Music: intent do app YouTube Music", () => {
    const { buttons } = openTargets(yt({ music: true }), "android", { inBrave: false });
    expect(buttons[0]!.href).toContain("intent://music.youtube.com/watch");
    expect(buttons[0]!.href).toContain("package=com.google.android.apps.youtube.music");
  });

  it("desktop: o 1º e o 2º botões são o mesmo https; sem Brave", () => {
    const { buttons } = openTargets(yt(), "desktop", { inBrave: false });
    expect(buttons).toHaveLength(2);
    expect(buttons[0]!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
    expect(buttons[1]!.href).toBe(`https://www.youtube.com/watch?v=${YT}`);
  });

  it("início de 42 s: todos os links do YouTube levam t=42", () => {
    for (const os of ["android", "ios", "desktop"] as const) {
      const { buttons, copyUrl } = openTargets(yt({ start: 42 }), os, { inBrave: false });
      for (const button of buttons) expect(decodeURIComponent(button.href)).toContain("t=42");
      expect(copyUrl).toContain("t=42");
    }
  });

  it("copyUrl é sempre o https do YouTube comum", () => {
    expect(openTargets(yt({ music: true }), "ios", { inBrave: false }).copyUrl).toBe(
      `https://www.youtube.com/watch?v=${YT}`,
    );
  });

  it("labelKeys usados pela interface", () => {
    const labels = openTargets({ ...yt(), spotify: { id: SP } }, "android", {
      inBrave: false,
    }).buttons.map((b) => b.labelKey);
    expect(labels).toEqual(["open.youtubeApp", "open.browser", "open.brave", "open.spotifyApp"]);
  });
});

describe("openTargets: Spotify", () => {
  it("só Spotify: um botão primário e copyUrl do Spotify", () => {
    for (const os of ["android", "ios", "desktop"] as const) {
      const { buttons, copyUrl } = openTargets({ spotify: { id: SP } }, os, { inBrave: false });
      expect(buttons).toEqual([
        {
          kind: "spotify-app",
          href: `https://open.spotify.com/track/${SP}`,
          labelKey: "open.spotifyApp",
          primary: true,
        },
      ]);
      expect(copyUrl).toBe(`https://open.spotify.com/track/${SP}`);
    }
  });

  it("YouTube + Spotify: o Spotify não é primário e vem por último", () => {
    const { buttons, copyUrl } = openTargets({ ...yt(), spotify: { id: SP } }, "desktop", {
      inBrave: false,
    });
    expect(buttons.map((b) => b.kind)).toEqual(["youtube-app", "youtube-browser", "spotify-app"]);
    expect(buttons.at(-1)!.primary).toBe(false);
    expect(copyUrl).toBe(`https://www.youtube.com/watch?v=${YT}`);
  });

  it("faixa sem nenhum link é erro explícito", () => {
    expect(() => openTargets({}, "desktop", { inBrave: false })).toThrow(/não tem link/);
  });
});

describe("hipóteses de openTargets × variantes de spikes/links.html", () => {
  // Enquanto o spike (T00) não for feito em aparelhos reais, `openTargets` precisa gerar
  // exatamente o que a página de teste manda testar. Quando o spike mudar a decisão,
  // mudam juntos o código, a página e este teste.
  const page = readFileSync(path.resolve(__dirname, "../../../spikes/links.html"), "utf8");
  const SPIKE_ID = "jNQXAC9IVRw";
  const hrefOf = (variant: string) => {
    const match = new RegExp(`<a id="${variant}" href="([^"]+)"`).exec(page);
    if (!match) throw new Error(`variante ${variant} não encontrada na página do spike`);
    return match[1]!;
  };
  const youtube = (music: boolean) => ({ youtube: { id: SPIKE_ID, start: 0, music } });

  it("V7 (intent do app YouTube) e V3 (https) no Android", () => {
    const { buttons } = openTargets(youtube(false), "android", { inBrave: false });
    expect(buttons[0]!.href).toBe(hrefOf("V7"));
    expect(buttons[1]!.href).toBe(hrefOf("V3"));
  });

  it("V8 (intent do Brave) no Android", () => {
    const { buttons } = openTargets(youtube(false), "android", { inBrave: false });
    expect(buttons.find((b) => b.kind === "brave")!.href).toBe(hrefOf("V8"));
  });

  it("V15 (intent do YouTube Music) no Android", () => {
    const { buttons } = openTargets(youtube(true), "android", { inBrave: false });
    expect(buttons[0]!.href).toBe(hrefOf("V15"));
  });

  it("V5 (youtube://) no iOS", () => {
    const { buttons } = openTargets(youtube(false), "ios", { inBrave: false });
    expect(buttons[0]!.href).toBe(hrefOf("V5"));
  });

  it("V1 (https do Spotify)", () => {
    const { buttons } = openTargets({ spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" } }, "ios", {
      inBrave: false,
    });
    expect(buttons[0]!.href).toBe(hrefOf("V1"));
  });
});

describe("detectOS e isInAppBrowser", () => {
  const ANDROID =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
  const IPHONE =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const MAC =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";
  const WINDOWS =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

  it("reconhece o sistema", () => {
    expect(detectOS(ANDROID, 5, "Linux armv8l")).toBe("android");
    expect(detectOS(IPHONE, 5, "iPhone")).toBe("ios");
    expect(detectOS(WINDOWS, 0, "Win32")).toBe("desktop");
    expect(detectOS(MAC, 0, "MacIntel")).toBe("desktop");
  });

  it("iPad que se apresenta como Mac (iPadOS 13+) é iOS", () => {
    expect(detectOS(MAC, 5, "MacIntel")).toBe("ios");
  });

  it("appleDevice separa iPhone e iPad só para o texto, e detectOS segue dizendo ios (T104)", () => {
    const IPAD =
      "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
    expect(appleDevice(IPHONE, 5, "iPhone")).toBe("iphone");
    expect(appleDevice(IPAD, 5, "iPad")).toBe("ipad");
    // iPadOS 13+ pede o site de Mac: só o toque o entrega
    expect(appleDevice(MAC, 5, "MacIntel")).toBe("ipad");
    expect(appleDevice(MAC, 0, "MacIntel")).toBeNull();
    expect(appleDevice(MAC, 1, "MacIntel")).toBeNull();
    expect(appleDevice(ANDROID, 5, "Linux armv8l")).toBeNull();
    expect(appleDevice(WINDOWS, 0, "Win32")).toBeNull();
    expect(appleDevice("")).toBeNull();
    expect(detectOS(IPAD, 5, "iPad")).toBe("ios");
  });

  it("sem informação nenhuma, é desktop", () => {
    expect(detectOS("")).toBe("desktop");
  });

  it("detecta navegadores embutidos de apps", () => {
    for (const ua of [
      `${IPHONE} Instagram 320.0`,
      `${ANDROID} [FBAN/FB4A;FBAV/450.0]`,
      `${ANDROID} Line/14.0.0`,
      `${ANDROID} musical_ly TikTok 34.0`,
      `${IPHONE} Snapchat/12.0`,
    ]) {
      expect(isInAppBrowser(ua), ua).toBe(true);
    }
    expect(isInAppBrowser(ANDROID)).toBe(false);
    expect(isInAppBrowser(IPHONE)).toBe(false);
  });
});
