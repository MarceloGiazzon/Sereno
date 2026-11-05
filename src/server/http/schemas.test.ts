import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_CREATOR_NAME,
  MAX_DESCRIPTION,
  MAX_NOTE,
  MAX_PLAYLIST_TITLE,
  MAX_REPORT_DETAILS,
  MAX_TRACKS,
  MAX_TRACK_ARTIST,
  MAX_TRACK_TEXT,
  MAX_TRACK_TITLE,
  MAX_URL,
  REPORT_REASONS,
} from "../../core/limits";
import { THEMES } from "../../core/themes";
import { reportReason } from "../db/schema";
import { resetEnvForTests } from "../env";
import {
  addTrackBody,
  adminAction,
  createPlaylistBody,
  generateInvitesBody,
  inviteLabelBody,
  playlistPatch,
  reorderBody,
  reportBody,
  resolveLinkBody,
  touchesReleases,
  trackPatch,
} from "./schemas";

const NUL = String.fromCharCode(0);

function configure(allowShortDays?: string) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("ALLOW_SHORT_DAYS", allowShortDays);
  resetEnvForTests();
}

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, value: unknown) =>
  schema.safeParse(value).success;

describe("playlistPatch", () => {
  it("aceita o pedido vazio e qualquer subconjunto dos campos", () => {
    expect(ok(playlistPatch, {})).toBe(true);
    expect(ok(playlistPatch, { title: "Oi" })).toBe(true);
    expect(
      ok(playlistPatch, {
        title: "Oi",
        description: null,
        creatorName: null,
        timezone: "America/Sao_Paulo",
        releaseTime: "08:00",
        startDate: "2026-12-01",
        calendarMode: "per_listener",
        dayLengthSeconds: 86_400,
      }),
    ).toBe(true);
  });

  it("recusa campo desconhecido, inclusive os que o servidor não deixa mudar", () => {
    for (const key of ["id", "slug", "status", "editTokenHash", "publishedAt", "extra"]) {
      expect(ok(playlistPatch, { [key]: "x" }), key).toBe(false);
    }
  });

  it("tema (T79): todo id de THEMES passa; desconhecido, vazio ou de outro tipo, não", () => {
    for (const theme of THEMES) expect(ok(playlistPatch, { theme }), theme).toBe(true);
    for (const theme of ["vaporwave", "", "Sereno", null, 1]) {
      expect(ok(playlistPatch, { theme }), String(theme)).toBe(false);
    }
  });

  it("limites de texto: o máximo passa, um a mais não", () => {
    const limits = {
      title: MAX_PLAYLIST_TITLE,
      description: MAX_DESCRIPTION,
      creatorName: MAX_CREATOR_NAME,
    };
    for (const [field, max] of Object.entries(limits)) {
      expect(ok(playlistPatch, { [field]: "a".repeat(max) }), field).toBe(true);
      expect(ok(playlistPatch, { [field]: "a".repeat(max + 1) }), field).toBe(false);
    }
  });

  it("o título pode ficar vazio (o rascunho se escreve aos poucos); descrição e nome aceitam null", () => {
    expect(ok(playlistPatch, { title: "" })).toBe(true);
    expect(ok(playlistPatch, { description: null, creatorName: null })).toBe(true);
    expect(ok(playlistPatch, { title: null })).toBe(false);
  });

  it("recusa o caractere nulo (U+0000), que o Postgres não guarda", () => {
    for (const field of ["title", "description", "creatorName"]) {
      expect(ok(playlistPatch, { [field]: `a${NUL}b` }), field).toBe(false);
      expect(ok(playlistPatch, { [field]: NUL }), field).toBe(false);
    }
  });

  it("fuso: só nome IANA", () => {
    for (const tz of ["UTC", "America/Sao_Paulo", "Europe/Lisbon"]) {
      expect(ok(playlistPatch, { timezone: tz }), tz).toBe(true);
    }
    for (const tz of [
      "",
      "local",
      "system",
      "UTC+3",
      "Marte/Olympus",
      "a".repeat(65),
      `UTC${NUL}`,
    ]) {
      expect(ok(playlistPatch, { timezone: tz }), JSON.stringify(tz)).toBe(false);
    }
  });

  it("horário: HH:mm de 00:00 a 23:59", () => {
    for (const time of ["00:00", "08:00", "23:59", "19:05"]) {
      expect(ok(playlistPatch, { releaseTime: time }), time).toBe(true);
    }
    for (const time of ["24:00", "8:00", "08:60", "08:00:00", "0800", "", " 08:00"]) {
      expect(ok(playlistPatch, { releaseTime: time }), time).toBe(false);
    }
  });

  it("data de início: só dia que existe, entre 2000 e 2999", () => {
    for (const date of ["2026-12-01", "2028-02-29", "2000-01-01", "2999-12-31"]) {
      expect(ok(playlistPatch, { startDate: date }), date).toBe(true);
    }
    for (const date of [
      "2026-02-31",
      "2027-02-29",
      "2026-13-01",
      "2026-00-10",
      "0000-01-01",
      "1999-12-31",
      "3000-01-01",
      "2026-1-1",
      "26-12-01",
      "2026-12-01T00:00",
      "",
    ]) {
      expect(ok(playlistPatch, { startDate: date }), date).toBe(false);
    }
  });

  it("dia de 24 h sempre; mais curto só com ALLOW_SHORT_DAYS=1, e nunca fora de 60 s a 24 h", () => {
    expect(ok(playlistPatch, { dayLengthSeconds: 86_400 })).toBe(true);
    expect(ok(playlistPatch, { dayLengthSeconds: 60 })).toBe(false);
    expect(ok(playlistPatch, { dayLengthSeconds: 3600 })).toBe(false);

    configure("1");
    expect(ok(playlistPatch, { dayLengthSeconds: 60 })).toBe(true);
    expect(ok(playlistPatch, { dayLengthSeconds: 3600 })).toBe(true);
    expect(ok(playlistPatch, { dayLengthSeconds: 86_400 })).toBe(true);
    for (const seconds of [59, 0, -1, 86_401, 1.5, Number.NaN, "3600"]) {
      expect(ok(playlistPatch, { dayLengthSeconds: seconds }), String(seconds)).toBe(false);
    }
  });

  it("modo do calendário: só fixed ou per_listener", () => {
    expect(ok(playlistPatch, { calendarMode: "fixed" })).toBe(true);
    expect(ok(playlistPatch, { calendarMode: "per_listener" })).toBe(true);
    expect(ok(playlistPatch, { calendarMode: "outro" })).toBe(false);
  });
});

describe("touchesReleases", () => {
  it("título, descrição e nome não mexem nos instantes; cada campo do calendário e o epílogo mexem", () => {
    expect(touchesReleases({ title: "x", description: null, creatorName: "Ana" })).toBe(false);
    expect(touchesReleases({})).toBe(false);
    for (const patch of [
      { timezone: "America/Sao_Paulo" },
      { releaseTime: "08:00" },
      { startDate: "2026-12-01" },
      { calendarMode: "per_listener" as const },
      { dayLengthSeconds: 86_400 },
      { epilogue: "x" }, // a liberação N+1 (T77)
      { epilogue: null }, // apagar também tira um instante de aviso
    ]) {
      expect(touchesReleases({ title: "x", ...patch })).toBe(true);
    }
  });
});

describe("trackPatch", () => {
  it("aceita o pedido vazio e recusa campo desconhecido", () => {
    expect(ok(trackPatch, {})).toBe(true);
    for (const key of ["id", "position", "coverUrl", "linkStatus", "youtubeId", "extra"]) {
      expect(ok(trackPatch, { [key]: "x" }), key).toBe(false);
    }
  });

  it("limites de texto: o máximo passa, um a mais não", () => {
    const limits = {
      title: MAX_TRACK_TITLE,
      artist: MAX_TRACK_ARTIST,
      note: MAX_NOTE,
      youtubeUrl: MAX_URL,
      spotifyUrl: MAX_URL,
    };
    for (const [field, max] of Object.entries(limits)) {
      expect(ok(trackPatch, { [field]: "a".repeat(max) }), field).toBe(true);
      expect(ok(trackPatch, { [field]: "a".repeat(max + 1) }), field).toBe(false);
    }
    const body = (n: number) => "a".repeat(n);
    expect(ok(trackPatch, { lyrics: { lang: "pt", body: body(MAX_TRACK_TEXT) } })).toBe(true);
    expect(ok(trackPatch, { lyrics: { lang: "pt", body: body(MAX_TRACK_TEXT + 1) } })).toBe(false);
    expect(ok(trackPatch, { translation: { lang: "pt", body: body(MAX_TRACK_TEXT + 1) } })).toBe(
      false,
    );
    expect(ok(trackPatch, { chords: { body: body(MAX_TRACK_TEXT) } })).toBe(true);
    expect(ok(trackPatch, { chords: { body: body(MAX_TRACK_TEXT + 1) } })).toBe(false);
  });

  it("recusa o caractere nulo (U+0000) em todo texto", () => {
    const bad = `a${NUL}b`;
    for (const patch of [
      { title: bad },
      { artist: bad },
      { note: bad },
      { lyrics: { lang: "pt", body: bad } },
      { translation: { lang: "pt", body: bad } },
      { chords: { body: bad } },
    ]) {
      expect(ok(trackPatch, patch), JSON.stringify(patch)).toBe(false);
    }
  });

  it("null remove o link ou o texto; bilhete vazio é permitido", () => {
    expect(
      ok(trackPatch, {
        youtubeUrl: null,
        spotifyUrl: null,
        lyrics: null,
        translation: null,
        chords: null,
      }),
    ).toBe(true);
    expect(ok(trackPatch, { note: "" })).toBe(true);
    expect(ok(trackPatch, { note: null })).toBe(false);
    expect(ok(trackPatch, { title: null })).toBe(false);
  });

  it("idioma é uma tag BCP 47; a cifra não leva idioma", () => {
    for (const lang of ["pt", "pt-BR", "es", "en", "zh-Hant-TW"]) {
      expect(ok(trackPatch, { lyrics: { lang, body: "x" } }), lang).toBe(true);
    }
    for (const lang of ["", "p", "português", "pt BR", "pt_BR", "x".repeat(11)]) {
      expect(ok(trackPatch, { lyrics: { lang, body: "x" } }), lang).toBe(false);
    }
    expect(ok(trackPatch, { chords: { lang: "pt", body: "C" } })).toBe(false);
    expect(ok(trackPatch, { lyrics: { body: "x" } })).toBe(false);
    expect(ok(trackPatch, { lyrics: { lang: "pt", body: "x", extra: 1 } })).toBe(false);
  });
});

describe("addTrackBody", () => {
  it("url obrigatória e dentro do limite; altUrl opcional, vazia ou nula", () => {
    expect(ok(addTrackBody, { url: "https://youtu.be/dQw4w9WgXcQ" })).toBe(true);
    expect(ok(addTrackBody, { url: "x", altUrl: "y" })).toBe(true);
    expect(ok(addTrackBody, { url: "x", altUrl: "" })).toBe(true);
    expect(ok(addTrackBody, { url: "x", altUrl: null })).toBe(true);
    expect(ok(addTrackBody, {})).toBe(false);
    expect(ok(addTrackBody, { url: "" })).toBe(false);
    expect(ok(addTrackBody, { url: "a".repeat(MAX_URL) })).toBe(true);
    expect(ok(addTrackBody, { url: "a".repeat(MAX_URL + 1) })).toBe(false);
    expect(ok(addTrackBody, { url: "x", altUrl: "a".repeat(MAX_URL + 1) })).toBe(false);
    expect(ok(addTrackBody, { url: "x", extra: 1 })).toBe(false);
    expect(ok(addTrackBody, { url: 42 })).toBe(false);
  });
});

describe("reorderBody", () => {
  it("lista de ids com no máximo 60", () => {
    expect(ok(reorderBody, { trackIds: [] })).toBe(true);
    expect(
      ok(reorderBody, { trackIds: Array.from({ length: MAX_TRACKS }, (_, i) => `id-${i}`) }),
    ).toBe(true);
    expect(
      ok(reorderBody, { trackIds: Array.from({ length: MAX_TRACKS + 1 }, (_, i) => `id-${i}`) }),
    ).toBe(false);
    expect(ok(reorderBody, {})).toBe(false);
    expect(ok(reorderBody, { trackIds: "a" })).toBe(false);
    expect(ok(reorderBody, { trackIds: [1] })).toBe(false);
    expect(ok(reorderBody, { trackIds: ["a".repeat(65)] })).toBe(false);
  });
});

describe("createPlaylistBody", () => {
  it("código de convite e fuso, ambos opcionais", () => {
    expect(ok(createPlaylistBody, {})).toBe(true);
    expect(ok(createPlaylistBody, { inviteCode: "abc", timezone: "America/Recife" })).toBe(true);
    expect(ok(createPlaylistBody, { timezone: "Marte/Olympus" })).toBe(false);
    expect(ok(createPlaylistBody, { inviteCode: "a".repeat(201) })).toBe(false);
    expect(ok(createPlaylistBody, { inviteCode: 1234 })).toBe(false);
    expect(ok(createPlaylistBody, { extra: 1 })).toBe(false);
  });
});

describe("resolveLinkBody", () => {
  it("só a url, de 1 a 500 caracteres", () => {
    expect(ok(resolveLinkBody, { url: "x" })).toBe(true);
    expect(ok(resolveLinkBody, { url: "" })).toBe(false);
    expect(ok(resolveLinkBody, { url: "a".repeat(MAX_URL + 1) })).toBe(false);
    expect(ok(resolveLinkBody, { url: "x", extra: 1 })).toBe(false);
  });
});

describe("reportBody", () => {
  const base = { slug: "lista-k7qx9m2p", reason: "spam" };

  it("os motivos são os do enum do banco, na mesma ordem", () => {
    expect([...REPORT_REASONS]).toEqual([...reportReason.enumValues]);
  });

  it("slug e motivo bastam; detalhes são opcionais e podem ser nulos", () => {
    expect(ok(reportBody, base)).toBe(true);
    expect(ok(reportBody, { ...base, details: null })).toBe(true);
    expect(ok(reportBody, { ...base, details: "" })).toBe(true);
    for (const reason of REPORT_REASONS) expect(ok(reportBody, { ...base, reason })).toBe(true);
  });

  it("motivo fora da lista, em outra caixa ou que não é texto não passa", () => {
    for (const reason of ["odio", "SPAM", "Spam", " spam", "", 1, null, undefined]) {
      expect(ok(reportBody, { ...base, reason }), String(reason)).toBe(false);
    }
  });

  it("detalhes: até 500 caracteres, sem o caractere nulo", () => {
    expect(ok(reportBody, { ...base, details: "x".repeat(MAX_REPORT_DETAILS) })).toBe(true);
    expect(ok(reportBody, { ...base, details: "x".repeat(MAX_REPORT_DETAILS + 1) })).toBe(false);
    expect(ok(reportBody, { ...base, details: `a${NUL}b` })).toBe(false);
    expect(ok(reportBody, { ...base, details: 5 })).toBe(false);
  });

  it("slug de 1 a 80 caracteres, sem campo a mais", () => {
    expect(ok(reportBody, { ...base, slug: "" })).toBe(false);
    expect(ok(reportBody, { ...base, slug: "a".repeat(80) })).toBe(true);
    expect(ok(reportBody, { ...base, slug: "a".repeat(81) })).toBe(false);
    expect(ok(reportBody, { ...base, playlistId: "x" })).toBe(false);
    expect(ok(reportBody, { reason: "spam" })).toBe(false);
  });
});

describe("adminAction", () => {
  const id = "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11";

  it("remover e restaurar não levam mais nada", () => {
    expect(ok(adminAction, { action: "remove" })).toBe(true);
    expect(ok(adminAction, { action: "restore" })).toBe(true);
    expect(ok(adminAction, { action: "remove", reportId: id })).toBe(false);
    expect(ok(adminAction, { action: "restore", extra: 1 })).toBe(false);
  });

  it("resolver exige o id da denúncia, em formato de uuid", () => {
    expect(ok(adminAction, { action: "resolve-report", reportId: id })).toBe(true);
    expect(ok(adminAction, { action: "resolve-report" })).toBe(false);
    expect(ok(adminAction, { action: "resolve-report", reportId: "1" })).toBe(false);
    expect(ok(adminAction, { action: "resolve-report", reportId: `${id}x` })).toBe(false);
    expect(ok(adminAction, { action: "resolve-report", reportId: id, extra: 1 })).toBe(false);
  });

  it("outra ação, em outra caixa, ou nenhuma: recusa", () => {
    for (const action of ["delete", "REMOVE", "Restore", "", 1, null, undefined]) {
      expect(ok(adminAction, { action }), String(action)).toBe(false);
    }
    expect(ok(adminAction, {})).toBe(false);
  });
});

describe("generateInvitesBody (T128)", () => {
  it("aceita nomes (1 a 50) ou uma quantidade (1 a 50), nunca os dois", () => {
    expect(ok(generateInvitesBody, { labels: ["Ana"] })).toBe(true);
    expect(ok(generateInvitesBody, { labels: Array.from({ length: 50 }, () => "a") })).toBe(true);
    expect(ok(generateInvitesBody, { count: 1 })).toBe(true);
    expect(ok(generateInvitesBody, { count: 50 })).toBe(true);
    expect(ok(generateInvitesBody, { labels: ["Ana"], count: 1 })).toBe(false);
    expect(ok(generateInvitesBody, {})).toBe(false);
  });

  it("recusa 0 e 51 de qualquer dos dois, e tipos errados", () => {
    expect(ok(generateInvitesBody, { labels: [] })).toBe(false);
    expect(ok(generateInvitesBody, { labels: Array.from({ length: 51 }, () => "a") })).toBe(false);
    for (const count of [0, 51, -1, 1.5, "3", null, NaN]) {
      expect(ok(generateInvitesBody, { count }), String(count)).toBe(false);
    }
    expect(ok(generateInvitesBody, { labels: "Ana" })).toBe(false);
    expect(ok(generateInvitesBody, { labels: [1] })).toBe(false);
    expect(ok(generateInvitesBody, { count: 2, extra: true })).toBe(false);
  });

  it("o nome vale até 60 caracteres depois de aparado, e sem U+0000", () => {
    expect(ok(generateInvitesBody, { labels: ["x".repeat(60)] })).toBe(true);
    expect(ok(generateInvitesBody, { labels: ["x".repeat(61)] })).toBe(false);
    expect(ok(generateInvitesBody, { labels: [`  ${"x".repeat(60)}  `] })).toBe(true);
    expect(ok(generateInvitesBody, { labels: [`a${NUL}b`] })).toBe(false);
  });

  it("o nome sai aparado (e vazio é aceito aqui: quem gera é que descarta)", () => {
    const parsed = generateInvitesBody.parse({ labels: ["  Ana  ", ""] });
    expect("labels" in parsed && parsed.labels).toEqual(["Ana", ""]);
  });
});

describe("inviteLabelBody (T128)", () => {
  it("só `label`, aparado, de 0 a 60", () => {
    expect(inviteLabelBody.parse({ label: "  Bia  " })).toEqual({ label: "Bia" });
    expect(ok(inviteLabelBody, { label: "" })).toBe(true);
    expect(ok(inviteLabelBody, { label: "x".repeat(61) })).toBe(false);
    expect(ok(inviteLabelBody, {})).toBe(false);
    expect(ok(inviteLabelBody, { label: "a", extra: 1 })).toBe(false);
    expect(ok(inviteLabelBody, { label: 5 })).toBe(false);
  });
});
