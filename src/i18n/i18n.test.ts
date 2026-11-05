import { describe, expect, it } from "vitest";
import { openTargets, type ClientOS, type TrackLinks } from "@/core/links";
import {
  AVAILABLE_LOCALES,
  createT,
  DEFAULT_LOCALE,
  getLocale as getLocaleOf,
  interpolate,
  LOCALES,
  LOCALE_COOKIE,
  type Locale,
} from "./index";
import { messages as en } from "./en";
import { messages as es } from "./es";
import { messages as ptBR } from "./pt-BR";

const headers = (init: { cookie?: string; acceptLanguage?: string }) => ({
  get: (name: string) =>
    name === "cookie"
      ? (init.cookie ?? null)
      : name === "accept-language"
        ? (init.acceptLanguage ?? null)
        : null,
});

describe("createT", () => {
  const t = createT("pt-BR");

  it("devolve o texto sem variáveis", () => {
    expect(t("app.name")).toBe("Sereno");
    expect(t("app.footer")).toBe("Sereno · código aberto");
  });

  it("interpola variáveis, inclusive repetidas e numéricas", () => {
    expect(t("listener.dayOf", { n: 5, total: 12 })).toBe("Dia 5 de 12");
    expect(t("listener.dayOf", { n: 0, total: 0 })).toBe("Dia 0 de 0");
    expect(t("ics.summary", { n: 3, title: "Doze canções" })).toBe(
      "Sereno · faixa 3 de “Doze canções”",
    );
  });

  it("deixa à vista a variável que faltou, em vez de quebrar", () => {
    expect(t("listener.dayOf", { n: 5 })).toBe("Dia 5 de {total}");
  });

  it("não reinterpola o valor: um nome digitado com {n} sai como foi digitado", () => {
    expect(t("listener.by", { name: "{n}" })).toBe("Uma playlist de {n}");
    expect(t("listener.dayOf", { n: "{total}", total: 12 })).toBe("Dia {total} de 12");
  });

  it("não trata `$&`, `$1` ou `$$` do valor como padrão de substituição", () => {
    expect(t("listener.by", { name: "$& $1 $$ $`" })).toBe("Uma playlist de $& $1 $$ $`");
  });

  it("só usa variáveis próprias: {constructor} e {__proto__} não pegam do protótipo", () => {
    expect(interpolate("a {constructor} b {__proto__} c {toString}", {})).toBe(
      "a {constructor} b {__proto__} c {toString}",
    );
    expect(interpolate("{hasOwnProperty}", { other: "x" })).toBe("{hasOwnProperty}");
    expect(interpolate("{constructor}", { constructor: "ok" })).toBe("ok");
  });

  it("sem variáveis, o texto passa intacto", () => {
    expect(interpolate("Dia {n}")).toBe("Dia {n}");
  });
});

describe("dicionários", () => {
  const keys = Object.keys(ptBR).sort();
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it.each([
    ["es", es],
    ["en", en],
  ])("%s tem as mesmas chaves do pt-BR", (_, dictionary) => {
    expect(Object.keys(dictionary).sort()).toEqual(keys);
  });

  it.each([
    ["es", es],
    ["en", en],
  ])("%s mantém as variáveis de cada texto", (_, dictionary) => {
    const mismatches = keys.filter(
      (key) =>
        JSON.stringify(placeholders(dictionary[key as keyof typeof dictionary])) !==
        JSON.stringify(placeholders(ptBR[key as keyof typeof ptBR])),
    );
    expect(mismatches).toEqual([]);
  });

  // Uma chave esquecida em português (cópia do pt-BR) passaria no teste das chaves. Só valem iguais
  // os nomes próprios, os números e as palavras que o português e o idioma têm em comum. As listas
  // são curtas de propósito: se uma cresceu, confira se não é tradução esquecida.
  const brands = [
    "app.name",
    "app.brand",
    "report.count",
    "reply.count",
    // Símbolos de unidade, iguais nas três línguas.
    "duration.hours",
    "duration.minutes",
    "duration.seconds",
    "editor.noteCount",
    "editor.platform.youtube",
    "editor.platform.ytMusic",
    "editor.platform.spotify",
    "editor.platform.both",
    // Os nomes dos provedores de entrada (M9).
    "auth.provider.facebook",
    "auth.provider.google",
  ];
  const sameWords = {
    es: [
      // Palavras que se escrevem igual em espanhol e português (M9, telas de conta).
      "account.deleteCancel",
      "account.emailAdding",
      "account.emailResending",
      "account.emailVerified",
      "account.methods",
      "auth.forgot.submitting",
      "auth.hide",
      "auth.login.resending",
      "auth.login.submit",
      "auth.login.submitting",
      "auth.passwordHint",
      "auth.show",
      "auth.signup.resending",
      "auth.verify.submitting",
      "account.status.published",
      "home.seeAll",
      "admin.noticesNext",
      "admin.noticesRun.wake",
      "admin.noticesStatus.late",
      "admin.statusPublished",
      "booklet.print",
      "invite.open",
      "account.receivedFrom",
      "editor.attaching",
      "editor.inviteReopen",
      "editor.inviteSend",
      "editor.republishing",
      "editor.unpublish",
      "editor.unpublishAction",
      "editor.unpublishSection",
      "editor.unpublishing",
      "editor.cancel",
      "editor.chordsPlaceholder",
      "editor.copy",
      "editor.duplicate",
      "editor.duplicating",
      "editor.edit",
      "editor.epilogue",
      "editor.lyrics",
      "editor.lyricsLang",
      "editor.mode.fixed",
      "editor.optional",
      "editor.playlistTitle",
      "editor.publish",
      "editor.publishing",
      "editor.released",
      "editor.repliesCancel",
      "editor.statusPublished",
      "editor.trackArtist",
      "epilogue.title",
      "feed.epilogue",
      "feed.linkTitle",
      "home.edit",
      "home.editNamed",
      "home.open",
      "home.openNamed",
      "ics.epilogueSummary",
      "import.field.artist",
      "import.field.epilogue",
      "import.field.lyrics",
      "import.field.title",
      "listener.releasedOf",
      "listener.report",
      "locale.label",
      "lyrics.original",
      "nova.importing",
      "open.copied",
      "reply.cancel",
      "reply.sending",
      "report.cancel",
      "report.reason",
      "report.sending",
      "report.title",
      "theme.auto",
      "theme.light",
      // Os nomes dos temas (T79) que se escrevem igual nas duas línguas.
      "editor.theme",
      "theme.argentina",
      "theme.brasil",
      "theme.claro",
      "theme.eco",
      "theme.halloween",
      "theme.mexico",
      "theme.nerd",
      "theme.sereno",
      "theme.synthwave",
    ],
    en: [
      "editor.chordsPlaceholder",
      "import.field.url",
      "lyrics.original",
      "theme.argentina",
      "theme.eco",
      "theme.halloween",
      "theme.nerd",
      "theme.sereno",
      "theme.synthwave",
    ],
  };

  it.each([
    ["es", es],
    ["en", en],
  ] as const)("%s traduz tudo, sem sobrar texto copiado do pt-BR", (name, dictionary) => {
    const allowed = new Set([...brands, ...sameWords[name]]);
    const copied = keys.filter(
      (key) =>
        !allowed.has(key) &&
        dictionary[key as keyof typeof dictionary] === ptBR[key as keyof typeof ptBR],
    );
    expect(copied).toEqual([]);
  });

  it("o placeholder do campo de colar o link cabe a 390 px (T88: até 22 caracteres)", () => {
    for (const dictionary of [ptBR, es, en]) {
      expect(dictionary["editor.pastePlaceholder"].length).toBeLessThanOrEqual(22);
    }
  });

  it("nenhum texto é vazio", () => {
    for (const dictionary of [es, en])
      expect(
        keys.filter((key) => dictionary[key as keyof typeof dictionary].trim() === ""),
      ).toEqual([]);
    const empty = keys.filter((key) => ptBR[key as keyof typeof ptBR].trim() === "");
    expect(empty).toEqual([]);
  });

  it("as chaves usam só letras, números e ponto (nomes estáveis para o código)", () => {
    expect(
      keys.filter((key) => !/^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/.test(key)),
    ).toEqual([]);
  });

  it("todo rótulo de botão que openTargets pode devolver existe no dicionário", () => {
    const variants: TrackLinks[] = [
      { youtube: { id: "dQw4w9WgXcQ", start: 0, music: false } },
      { youtube: { id: "dQw4w9WgXcQ", start: 30, music: true } },
      { spotify: { id: "4cOdK2wGLETKBW3PvgPWqT" } },
      {
        youtube: { id: "dQw4w9WgXcQ", start: 0, music: false },
        spotify: { id: "4cOdK2wGLETKBW3PvgPWqT" },
      },
    ];
    const labelKeys = new Set<string>();
    for (const links of variants)
      for (const os of ["android", "ios", "desktop"] as ClientOS[])
        for (const inBrave of [false, true])
          for (const button of openTargets(links, os, { inBrave }).buttons)
            labelKeys.add(button.labelKey);

    expect(labelKeys.size).toBeGreaterThanOrEqual(5);
    expect([...labelKeys].filter((key) => !(key in ptBR))).toEqual([]);
  });
});

describe("LOCALES", () => {
  it("são tags de idioma válidas (vão para <html lang>)", () => {
    for (const locale of LOCALES) expect(Intl.getCanonicalLocales(locale)).toEqual([locale]);
    expect(LOCALES).toContain(DEFAULT_LOCALE);
  });
});

// A lógica de escolha é testada com as três línguas à disposição; o que vale hoje, mais abaixo.
const getLocale = (h: ReturnType<typeof headers>) => getLocaleOf(h, LOCALES);

describe("getLocale", () => {
  it("usa pt-BR quando não há cookie nem Accept-Language", () => {
    expect(getLocale(headers({}))).toBe("pt-BR");
  });

  it("segue o Accept-Language", () => {
    expect(getLocale(headers({ acceptLanguage: "es-MX,es;q=0.9" }))).toBe("es");
    expect(getLocale(headers({ acceptLanguage: "en-US,en;q=0.9,pt;q=0.8" }))).toBe("en");
    expect(getLocale(headers({ acceptLanguage: "pt-PT" }))).toBe("pt-BR");
  });

  it("respeita o peso q, não a ordem escrita", () => {
    expect(getLocale(headers({ acceptLanguage: "en;q=0.5, es;q=0.9" }))).toBe("es");
    expect(getLocale(headers({ acceptLanguage: "fr, en;q=0.4, es;q=0.8" }))).toBe("es");
  });

  it("em empate de peso vale a ordem escrita", () => {
    expect(getLocale(headers({ acceptLanguage: "en, es" }))).toBe("en");
    expect(getLocale(headers({ acceptLanguage: "es;q=0.7, en;q=0.7" }))).toBe("es");
  });

  it("ignora q=0, curinga e línguas que não existem; sem sobra, pt-BR", () => {
    expect(getLocale(headers({ acceptLanguage: "es;q=0, en;q=0.1" }))).toBe("en");
    expect(getLocale(headers({ acceptLanguage: "*" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "fr-FR,de;q=0.8,ja;q=0.5" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "es;q=abc, en" }))).toBe("en");
  });

  it('q=0 quer dizer "não aceito": nunca é escolhido, nem sozinho', () => {
    expect(getLocale(headers({ acceptLanguage: "es;q=0" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "es;q=0.0, en;q=0" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "fr, es;q=0" }))).toBe("pt-BR");
  });

  it("qualquer pt vale pt-BR, e vence uma língua de menor peso", () => {
    expect(getLocale(headers({ acceptLanguage: "pt-PT,en;q=0.5" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "pt,es;q=0.5" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "PT-br,es;q=0.5" }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: "es;q=0.4,pt-PT;q=0.8" }))).toBe("pt-BR");
  });

  it("o cookie vale mais que o Accept-Language", () => {
    expect(
      getLocale(headers({ cookie: `${LOCALE_COOKIE}=en`, acceptLanguage: "es,pt;q=0.5" })),
    ).toBe("en");
    expect(
      getLocale(headers({ cookie: `a=1; ${LOCALE_COOKIE}=es; b=2`, acceptLanguage: "en" })),
    ).toBe("es");
  });

  it("cookie com valor desconhecido ou quebrado cai no Accept-Language", () => {
    expect(getLocale(headers({ cookie: `${LOCALE_COOKIE}=fr`, acceptLanguage: "es" }))).toBe("es");
    expect(getLocale(headers({ cookie: `${LOCALE_COOKIE}=%E0%A4%A`, acceptLanguage: "en" }))).toBe(
      "en",
    );
    expect(getLocale(headers({ cookie: `${LOCALE_COOKIE}=`, acceptLanguage: "en" }))).toBe("en");
  });

  it("não confunde cookies de nome parecido", () => {
    expect(getLocale(headers({ cookie: "x_sereno_locale=en" }))).toBe("pt-BR");
    expect(getLocale(headers({ cookie: "sereno_locale_x=en" }))).toBe("pt-BR");
    expect(getLocale(headers({ cookie: "sereno_locale" }))).toBe("pt-BR");
  });

  it("só lê os 20 primeiros idiomas do Accept-Language", () => {
    expect(getLocale(headers({ acceptLanguage: `${"fr,".repeat(20)}es` }))).toBe("pt-BR");
    expect(getLocale(headers({ acceptLanguage: `${"fr,".repeat(19)}es` }))).toBe("es");
  });

  it("entrada hostil não quebra nem demora", () => {
    const hostile = "es;q=0.9,".repeat(50_000);
    const start = performance.now();
    expect(getLocale(headers({ acceptLanguage: hostile }))).toBe("es");
    expect(getLocale(headers({ cookie: `${LOCALE_COOKIE}=${"%".repeat(50_000)}` }))).toBe("pt-BR");
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("devolve sempre uma língua que existe", () => {
    const inputs = ["", "x", ";;;", ",,,", "en;q=", "q=1", "es;;q=1", "\u0000", "pt-BR,pt;q=0.9"];
    for (const acceptLanguage of inputs)
      expect(LOCALES).toContain(getLocale(headers({ acceptLanguage })) satisfies Locale);
  });
});

describe("createT e a língua", () => {
  it("t sabe em que língua foi criado e traduz de fato", () => {
    expect(createT("es").locale).toBe("es");
    expect(createT("es")("home.cta")).toBe("Crear playlist");
    expect(createT("en")("listener.dayOf", { n: 5, total: 12 })).toBe("Day 5 of 12");
    expect(createT("pt-BR").locale).toBe("pt-BR");
  });
});

describe("línguas disponíveis", () => {
  const translated = (dictionary: object) => dictionary !== ptBR;

  it("pt-BR sempre está", () => {
    expect(AVAILABLE_LOCALES).toContain("pt-BR");
  });

  it("es e en só valem quando o dicionário é de fato outro (hoje é o próprio pt-BR)", () => {
    expect(AVAILABLE_LOCALES.includes("es")).toBe(translated(es));
    expect(AVAILABLE_LOCALES.includes("en")).toBe(translated(en));
  });

  it("sem tradução, Accept-Language: en não vira <html lang=en> sobre texto em português", () => {
    expect(getLocaleOf(headers({ acceptLanguage: "en-US,en;q=0.9" }))).toBe(
      translated(en) ? "en" : "pt-BR",
    );
  });

  it("uma língua indisponível cede a vez à próxima preferida", () => {
    expect(getLocaleOf(headers({ acceptLanguage: "es,pt;q=0.5" }), ["pt-BR", "en"])).toBe("pt-BR");
    expect(getLocaleOf(headers({ acceptLanguage: "es,en;q=0.5" }), ["pt-BR", "en"])).toBe("en");
  });

  it("o cookie de uma língua indisponível é ignorado", () => {
    expect(
      getLocaleOf(headers({ cookie: `${LOCALE_COOKIE}=es`, acceptLanguage: "en" }), [
        "pt-BR",
        "en",
      ]),
    ).toBe("en");
    expect(getLocaleOf(headers({ cookie: `${LOCALE_COOKIE}=es` }), ["pt-BR"])).toBe("pt-BR");
  });
});
