import fc from "fast-check";
import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import {
  calendarEditable,
  isRealDate,
  firstReleaseAt,
  isValidTimezone,
  maxReachedPosition,
  maxRevealStartedPosition,
  nextReleaseAfter,
  phaseAt,
  PREVIEW_REVEAL_FRACTION,
  previewAt,
  releaseAt,
  releasedCount,
  revealStartAt,
  timeline,
  type CalendarConfig,
} from "./calendar";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const fixed = (overrides: Partial<CalendarConfig> = {}): CalendarConfig => ({
  startDate: "2026-12-01",
  releaseTime: "08:00",
  timezone: "America/Sao_Paulo",
  mode: "fixed",
  dayLengthSeconds: 86_400,
  ...overrides,
});

const perListener = (overrides: Partial<CalendarConfig> = {}) =>
  fixed({ mode: "per_listener", ...overrides });

const iso = (d: Date) => d.toISOString();

describe("releaseAt: calendário fixo", () => {
  it("São Paulo, 2026-12-01 08:00, posição 1", () => {
    expect(iso(releaseAt(fixed(), 1))).toBe("2026-12-01T11:00:00.000Z");
  });

  it("São Paulo, posição 5", () => {
    expect(iso(releaseAt(fixed(), 5))).toBe("2026-12-05T11:00:00.000Z");
  });

  it("Montevidéu, 2026-12-01 20:30, posição 2", () => {
    const cfg = fixed({ timezone: "America/Montevideo", releaseTime: "20:30" });
    expect(iso(releaseAt(cfg, 2))).toBe("2026-12-02T23:30:00.000Z");
  });

  it("Lisboa, fim do horário de verão: a posição 2 chega 25 h depois da 1", () => {
    const cfg = fixed({ timezone: "Europe/Lisbon", startDate: "2026-10-24" });
    expect(iso(releaseAt(cfg, 1))).toBe("2026-10-24T07:00:00.000Z");
    expect(iso(releaseAt(cfg, 2))).toBe("2026-10-25T08:00:00.000Z");
    expect(releaseAt(cfg, 2).getTime() - releaseAt(cfg, 1).getTime()).toBe(25 * HOUR);
  });

  it("Nova York, hora que não existe (2027-03-14 02:30): devolve um instante válido", () => {
    const cfg = fixed({
      timezone: "America/New_York",
      startDate: "2027-03-14",
      releaseTime: "02:30",
    });
    expect(iso(releaseAt(cfg, 1))).toBe("2027-03-14T07:30:00.000Z");
  });

  it("mantém o horário de parede em todos os dias, atravessando o horário de verão", () => {
    const cfg = fixed({ timezone: "Europe/Lisbon", startDate: "2026-10-20" });
    for (let position = 1; position <= 12; position++) {
      const local = DateTime.fromJSDate(releaseAt(cfg, position), { zone: "Europe/Lisbon" });
      expect([local.hour, local.minute]).toEqual([8, 0]);
    }
  });

  it("não acumula erro: o resultado não depende de passos anteriores", () => {
    const cfg = fixed({
      timezone: "America/New_York",
      startDate: "2027-03-13",
      releaseTime: "02:30",
    });
    // Dia 14 cai na hora inexistente e é empurrado; o dia 15 volta para 02:30 de verdade.
    const local = DateTime.fromJSDate(releaseAt(cfg, 3), { zone: "America/New_York" });
    expect([local.day, local.hour, local.minute]).toEqual([15, 2, 30]);
  });

  it("início na lacuna do horário de verão: só aquele dia é empurrado, os seguintes voltam à hora (T108)", () => {
    const cfg = fixed({
      timezone: "America/New_York",
      startDate: "2027-03-14", // 02:30 não existe nesse dia
      releaseTime: "02:30",
    });
    const local = (position: number) =>
      DateTime.fromJSDate(releaseAt(cfg, position), { zone: "America/New_York" });
    // dia 1 às 03:30, dias 2 a 5 às 02:30 de verdade (antes todos saíam às 03:30)
    expect([local(1).day, local(1).hour, local(1).minute]).toEqual([14, 3, 30]);
    for (const position of [2, 3, 4, 5]) {
      expect([local(position).day, local(position).hour, local(position).minute]).toEqual([
        14 + position - 1,
        2,
        30,
      ]);
    }
  });

  it("hora repetida no fim do horário de verão (01:30 duas vezes): as escolhas do Luxon, as mesmas de antes (T108)", () => {
    // 2026-11-01 em Nova York: 01:30 acontece duas vezes (EDT, 05:30Z, e depois EST, 06:30Z). Lendo a data
    // de início o Luxon fica com a segunda; somando dias a uma hora de parede, com a primeira. A T108
    // não mudou nenhum dos dois caminhos; este teste fixa os dois.
    const onTheDay = fixed({
      timezone: "America/New_York",
      startDate: "2026-11-01",
      releaseTime: "01:30",
    });
    expect(iso(releaseAt(onTheDay, 1))).toBe("2026-11-01T06:30:00.000Z");
    const earlier = fixed({
      timezone: "America/New_York",
      startDate: "2026-10-30",
      releaseTime: "01:30",
    });
    expect(iso(releaseAt(earlier, 3))).toBe("2026-11-01T05:30:00.000Z");
    // e o dia seguinte ao repetido é normal
    expect(iso(releaseAt(onTheDay, 2))).toBe("2026-11-02T06:30:00.000Z");
  });

  it("dayLengthSeconds = 300, posição 3: primeira + 600 s", () => {
    const cfg = fixed({ dayLengthSeconds: 300 });
    const first = releaseAt(cfg, 1);
    expect(releaseAt(cfg, 3).getTime() - first.getTime()).toBe(600_000);
  });

  it("rejeita posição 0, negativa ou fracionária com RangeError", () => {
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => releaseAt(fixed(), bad)).toThrow(RangeError);
    }
  });

  it("lança erro para data ou fuso inválidos", () => {
    expect(() => firstReleaseAt(fixed({ startDate: "2026-13-45" }))).toThrow(/calendário inválido/);
    expect(() => firstReleaseAt(fixed({ timezone: "Marte/Base" }))).toThrow(/calendário inválido/);
    expect(() => firstReleaseAt(fixed({ releaseTime: "25:99" }))).toThrow(/calendário inválido/);
  });
});

describe("releaseAt: modo presente", () => {
  const start = new Date("2026-12-03T15:20:00.000Z");

  it("posição 1 é o início do ouvinte e a 2 vem um dia depois", () => {
    const cfg = perListener();
    expect(iso(releaseAt(cfg, 1, start))).toBe("2026-12-03T15:20:00.000Z");
    expect(iso(releaseAt(cfg, 2, start))).toBe("2026-12-04T15:20:00.000Z");
  });

  it("sem início do ouvinte, lança erro", () => {
    expect(() => releaseAt(perListener(), 1)).toThrow();
    expect(() => firstReleaseAt(perListener())).toThrow(/listenerStartedAt/);
  });

  it("ignora startDate e releaseTime", () => {
    const cfg = perListener({ startDate: "2020-01-01", releaseTime: "03:00" });
    expect(iso(releaseAt(cfg, 1, start))).toBe(iso(start));
  });

  it("com dayLengthSeconds = 300, cada faixa vem 5 minutos depois", () => {
    const cfg = perListener({ dayLengthSeconds: 300 });
    expect(iso(releaseAt(cfg, 2, start))).toBe("2026-12-03T15:25:00.000Z");
  });
});

describe("revealStartAt e phaseAt", () => {
  it("com dia de 24 h, revealStartAt = releaseAt − 24 h", () => {
    const cfg = fixed();
    expect(revealStartAt(cfg, 3).getTime()).toBe(releaseAt(cfg, 3).getTime() - DAY);
  });

  it("com dia de 300 s, revealStartAt = releaseAt − 300 s", () => {
    const cfg = fixed({ dayLengthSeconds: 300 });
    expect(revealStartAt(cfg, 3).getTime()).toBe(releaseAt(cfg, 3).getTime() - 300_000);
  });

  it("a janela nunca passa de 24 h, mesmo com dia maior que isso", () => {
    const cfg = fixed({ dayLengthSeconds: 2 * 86_400 });
    expect(revealStartAt(cfg, 2).getTime()).toBe(releaseAt(cfg, 2).getTime() - DAY);
  });

  describe("phaseAt nas fronteiras", () => {
    const release = new Date("2026-12-02T11:00:00.000Z");
    const revealStart = new Date(release.getTime() - DAY);
    const at = (d: Date, ms: number) => new Date(d.getTime() + ms);

    it.each([
      ["revealStart − 1 ms", "locked", at(revealStart, -1)],
      ["revealStart", "revealing", revealStart],
      ["releaseAt − 1 ms", "revealing", at(release, -1)],
      ["releaseAt", "released", release],
      ["releaseAt + 1 dia", "released", at(release, DAY)],
    ] as const)("%s → %s", (_name, expected, now) => {
      expect(phaseAt(now, revealStart, release)).toBe(expected);
    });
  });
});

describe("timeline, releasedCount e maxReachedPosition", () => {
  it("timeline devolve uma entrada por faixa, com a fase de cada uma", () => {
    const cfg = fixed();
    // Liberações às 11:00Z de 12-01, 12-02, 12-03 e 12-04. Em 12-02 12:00Z: a 1 e a 2 já saíram,
    // a janela da 3 abriu às 12-02 11:00Z e a da 4 só abre em 12-03 11:00Z.
    const entries = timeline(cfg, 4, new Date("2026-12-02T12:00:00.000Z"));
    expect(entries.map((e) => [e.position, e.phase])).toEqual([
      [1, "released"],
      [2, "released"],
      [3, "revealing"],
      [4, "locked"],
    ]);
    expect(releasedCount(entries)).toBe(2);
  });

  it("timeline de uma playlist vazia é vazia", () => {
    expect(timeline(fixed(), 0, new Date())).toEqual([]);
  });

  it("modo fixo: maxReachedPosition = faixas já liberadas", () => {
    const now = new Date("2026-12-03T12:00:00.000Z");
    expect(maxReachedPosition(fixed(), 10, now, [])).toBe(3);
    expect(maxReachedPosition(fixed(), 2, now, [])).toBe(2);
  });

  it("modo presente: ouvintes com início em t e t + 2 dias, agora = t + 3 dias → 4", () => {
    const t = new Date("2026-12-01T10:00:00.000Z");
    const t2 = new Date(t.getTime() + 2 * DAY);
    const now = new Date(t.getTime() + 3 * DAY);
    expect(maxReachedPosition(perListener(), 10, now, [t, t2])).toBe(4);
    expect(maxReachedPosition(perListener(), 10, now, [t2, t])).toBe(4);
  });

  it("modo presente sem ouvintes: 0", () => {
    expect(maxReachedPosition(perListener(), 10, new Date(), [])).toBe(0);
  });

  it("maxRevealStartedPosition conta também a que está em revelação (D-021)", () => {
    // Em 12-02 12:00Z a 1 e a 2 saíram e a janela da 3 está aberta.
    const now = new Date("2026-12-02T12:00:00.000Z");
    expect(maxRevealStartedPosition(fixed(), 4, now, [])).toBe(3);
    // Um instante antes da janela da 3 abrir (12-02 11:00Z), só as 2 liberadas.
    expect(maxRevealStartedPosition(fixed(), 4, new Date("2026-12-02T10:59:59.999Z"), [])).toBe(2);
    const t = new Date("2026-12-01T10:00:00.000Z");
    const later = new Date(t.getTime() + 2 * DAY);
    // Modo presente: o ouvinte mais adiantado, que tem a 3 liberada e a 4 em revelação.
    expect(maxRevealStartedPosition(perListener(), 10, later, [later, t])).toBe(4);
    expect(maxRevealStartedPosition(perListener(), 10, later, [])).toBe(0);
  });
});

describe("calendarEditable", () => {
  const before = new Date("2026-11-29T12:00:00.000Z"); // antes da janela da faixa 1 abrir
  const after = new Date("2026-12-01T12:00:00.000Z"); // depois das 11:00Z da faixa 1

  it("rascunho: sempre", () => {
    expect(calendarEditable("draft", fixed(), 5, after, 0)).toBe(true);
    expect(calendarEditable("draft", perListener(), 5, after, 3)).toBe(true);
  });

  it("publicada, fixa: só enquanto nenhuma revelação começou, e não só a liberação (T100)", () => {
    expect(calendarEditable("published", fixed(), 5, before, 0)).toBe(true);
    expect(calendarEditable("published", fixed(), 5, after, 0)).toBe(false);
    // A janela da faixa 1 abre 24 h antes das 11:00Z de 12-01: um instante antes ainda dá, no instante não.
    expect(calendarEditable("published", fixed(), 5, new Date("2026-11-30T10:59:59.999Z"), 0)).toBe(
      true,
    );
    expect(calendarEditable("published", fixed(), 5, new Date("2026-11-30T11:00:00.000Z"), 0)).toBe(
      false,
    );
    // Com a faixa 1 se revelando e nada liberado ainda: o bilhete já foi visto embaralhado.
    expect(calendarEditable("published", fixed(), 5, new Date("2026-12-01T09:00:00.000Z"), 0)).toBe(
      false,
    );
  });

  it("publicada, fixa, sem faixas: editável", () => {
    expect(calendarEditable("published", fixed(), 0, after, 0)).toBe(true);
  });

  it("publicada, presente: 0 ouvintes → sim; 1 ouvinte → não", () => {
    expect(calendarEditable("published", perListener(), 5, after, 0)).toBe(true);
    expect(calendarEditable("published", perListener(), 5, after, 1)).toBe(false);
  });

  it("pausada trava exatamente como publicada (D7): quem já ouviu viu as faixas", () => {
    const instants = [
      new Date("2026-11-29T12:00:00.000Z"),
      new Date("2026-11-30T10:59:59.999Z"),
      new Date("2026-11-30T11:00:00.000Z"),
      new Date("2026-12-01T09:00:00.000Z"),
      after,
    ];
    for (const now of instants) {
      for (const count of [0, 5]) {
        expect(calendarEditable("paused", fixed(), count, now, 0)).toBe(
          calendarEditable("published", fixed(), count, now, 0),
        );
      }
    }
    expect(calendarEditable("paused", fixed(), 5, after, 0)).toBe(false);
    expect(calendarEditable("paused", fixed(), 5, before, 0)).toBe(true);
    expect(calendarEditable("paused", perListener(), 5, after, 0)).toBe(true);
    expect(calendarEditable("paused", perListener(), 5, after, 1)).toBe(false);
  });
});

describe("propriedade: o horário de parede por dia dá o mesmo que somar dias a partir do dia 1 (T108)", () => {
  /** A função de antes da T108, copiada só para comparar. */
  const before = (cfg: CalendarConfig, position: number): Date =>
    DateTime.fromJSDate(firstReleaseAt(cfg), { zone: cfg.timezone })
      .plus({ days: position - 1 })
      .toJSDate();

  it("para todo dia que não cai na lacuna do dia de início", () => {
    const zones = [
      "America/New_York",
      "Europe/Lisbon",
      "Australia/Sydney",
      "America/Sao_Paulo",
      "UTC",
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...zones),
        fc.date({
          min: new Date("2026-01-01T00:00:00Z"),
          max: new Date("2030-12-31T00:00:00Z"),
          noInvalidDate: true,
        }),
        fc.integer({ min: 0, max: 23 }),
        fc.constantFrom(0, 30),
        fc.integer({ min: 1, max: 40 }),
        (timezone, day, hour, minute, position) => {
          const startDate = DateTime.fromJSDate(day, { zone: "utc" }).toISODate()!;
          const releaseTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
          const cfg = fixed({ timezone, startDate, releaseTime });
          // O dia de início cai na lacuna: o de antes deslocava todos os dias, e a regra nova é outra.
          const start = DateTime.fromJSDate(firstReleaseAt(cfg), { zone: timezone });
          fc.pre(start.hour === hour && start.minute === minute);
          expect(releaseAt(cfg, position).getTime()).toBe(before(cfg, position).getTime());
        },
      ),
      { numRuns: 500 },
    );
  }, 20_000);
});

describe("isRealDate (T106)", () => {
  it("só dia que existe, de 2000 a 2999", () => {
    for (const ok of ["2000-01-01", "2026-12-01", "2028-02-29", "2999-12-31"]) {
      expect(isRealDate(ok), ok).toBe(true);
    }
    for (const bad of [
      "0000-01-01",
      "1999-12-31",
      "3000-01-01",
      "2026-02-31",
      "2027-02-29",
      "2026-13-01",
      "lixo",
      "",
    ]) {
      expect(isRealDate(bad), bad).toBe(false);
    }
  });
});

describe("isValidTimezone", () => {
  it.each([
    ["America/Sao_Paulo", true],
    ["Europe/Lisbon", true],
    ["Asia/Kolkata", true],
    ["UTC", true],
    ["Marte/Base", false],
    ["", false],
    [" ", false],
  ])("%j → %s", (tz, expected) => {
    expect(isValidTimezone(tz)).toBe(expected);
  });

  it("recusa apelidos que dependem da máquina e formatos que não são IANA", () => {
    for (const tz of ["local", "system", "default", "UTC+3", "+03:00", "-0300"]) {
      expect(isValidTimezone(tz)).toBe(false);
    }
  });
});

describe("propriedade: intervalo entre faixas consecutivas", () => {
  const zones = [
    "America/Sao_Paulo",
    "America/Montevideo",
    "America/New_York",
    "America/Mexico_City",
    "America/Argentina/Buenos_Aires",
    "Europe/Lisbon",
    "Europe/Madrid",
    "Asia/Tokyo",
    "Australia/Sydney",
    "Pacific/Auckland",
  ];
  const day0 = Date.UTC(2026, 0, 1);
  const lastDay = Date.UTC(2028, 11, 31);
  const startDate = fc
    .integer({ min: 0, max: Math.round((lastDay - day0) / DAY) })
    .map((offset) => new Date(day0 + offset * DAY).toISOString().slice(0, 10));
  const releaseTime = fc.constantFrom(
    "00:00",
    "01:30",
    "02:30",
    "03:00",
    "08:00",
    "12:00",
    "23:59",
  );

  it("fica entre 23 h e 25 h para 10 fusos reais e datas de 2026 a 2028", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...zones),
        startDate,
        releaseTime,
        fc.integer({ min: 1, max: 60 }),
        (timezone, date, time, position) => {
          const cfg = fixed({ timezone, startDate: date, releaseTime: time });
          const gap = releaseAt(cfg, position + 1).getTime() - releaseAt(cfg, position).getTime();
          expect(gap).toBeGreaterThanOrEqual(23 * HOUR);
          expect(gap).toBeLessThanOrEqual(25 * HOUR);
        },
      ),
      { numRuns: 500 },
    );
  });

  it("as liberações crescem de forma estritamente monotônica", () => {
    fc.assert(
      fc.property(fc.constantFrom(...zones), startDate, releaseTime, (timezone, date, time) => {
        const cfg = fixed({ timezone, startDate: date, releaseTime: time });
        const times = Array.from({ length: 40 }, (_, i) => releaseAt(cfg, i + 1).getTime());
        for (let i = 1; i < times.length; i++) expect(times[i]!).toBeGreaterThan(times[i - 1]!);
      }),
      { numRuns: 200 },
    );
  }, 20_000); // 2,9 s sozinho; passou dos 5 s com a máquina carregada (T104)
});

describe("previewAt (prévia do criador)", () => {
  it("é a abertura da janela da faixa mais 60% dela, no calendário fixo", () => {
    const cfg = fixed();
    expect(PREVIEW_REVEAL_FRACTION).toBe(0.6);
    for (const day of [1, 2, 7, 12]) {
      expect(previewAt(cfg, day).getTime()).toBe(revealStartAt(cfg, day).getTime() + 0.6 * DAY);
    }
    // Dia 2 (2/12 às 8 h em São Paulo = 11:00Z): a janela abre em 1/12 11:00Z; 60% de 24 h é 14 h 24 min.
    expect(iso(previewAt(cfg, 2))).toBe("2026-12-02T01:24:00.000Z");
  });

  it("no dia N, a faixa N está em revelação, as de antes já chegaram e as de depois estão fechadas", () => {
    for (const cfg of [fixed(), fixed({ dayLengthSeconds: 300 }), fixed({ timezone: "UTC" })]) {
      for (let day = 1; day <= 6; day++) {
        const now = previewAt(cfg, day);
        const phases = timeline(cfg, 6, now).map((entry) => entry.phase);
        expect(phases[day - 1], `dia ${day}`).toBe("revealing");
        phases.slice(0, day - 1).forEach((phase) => expect(phase).toBe("released"));
        phases.slice(day).forEach((phase) => expect(phase).toBe("locked"));
      }
    }
  });

  it("dia 1: nada chegou ainda", () => {
    const now = previewAt(fixed(), 1);
    expect(releasedCount(timeline(fixed(), 5, now))).toBe(0);
  });

  it("modo presente: conta a partir do início do ouvinte dado", () => {
    const cfg = perListener();
    const start = new Date("2026-12-05T15:30:00Z");
    const now = previewAt(cfg, 3, start);
    expect(now.getTime()).toBe(revealStartAt(cfg, 3, start).getTime() + 0.6 * DAY);
    expect(timeline(cfg, 5, now, start).map((e) => e.phase)).toEqual([
      "released",
      "released",
      "revealing",
      "locked",
      "locked",
    ]);
  });

  it("dia curto: 60% de uma janela de 300 s; dia longo: 60% da janela de 24 h", () => {
    expect(previewAt(fixed({ dayLengthSeconds: 300 }), 4).getTime()).toBe(
      revealStartAt(fixed({ dayLengthSeconds: 300 }), 4).getTime() + 180_000,
    );
    const long = fixed({ dayLengthSeconds: 2 * 86_400 });
    expect(previewAt(long, 3).getTime()).toBe(revealStartAt(long, 3).getTime() + 0.6 * DAY);
  });

  it("a posição inválida lança, como releaseAt", () => {
    expect(() => previewAt(fixed(), 0)).toThrow(RangeError);
    expect(() => previewAt(fixed(), 1.5)).toThrow(RangeError);
  });
});

describe("nextReleaseAfter", () => {
  const cfg = fixed({ timezone: "UTC" });
  const entries = timeline(cfg, 3, new Date("2026-12-01T00:00:00Z"));

  it("é a próxima faixa a chegar, no instante exato dela", () => {
    expect(iso(nextReleaseAfter(entries, new Date("2026-11-30T00:00:00Z"))!)).toBe(
      "2026-12-01T08:00:00.000Z",
    );
    expect(iso(nextReleaseAfter(entries, new Date("2026-12-01T08:00:00.001Z"))!)).toBe(
      "2026-12-02T08:00:00.000Z",
    );
  });

  it("a faixa que chega exatamente em `now` já está liberada: o próximo é o seguinte", () => {
    expect(iso(nextReleaseAfter(entries, new Date("2026-12-01T08:00:00.000Z"))!)).toBe(
      "2026-12-02T08:00:00.000Z",
    );
    expect(iso(nextReleaseAfter(entries, new Date("2026-12-01T07:59:59.999Z"))!)).toBe(
      "2026-12-01T08:00:00.000Z",
    );
  });

  it("depois da última faixa, ou sem faixas, não há próximo", () => {
    expect(nextReleaseAfter(entries, new Date("2026-12-03T08:00:00Z"))).toBeNull();
    expect(nextReleaseAfter([], new Date("2026-12-01T00:00:00Z"))).toBeNull();
  });

  it("propriedade: é o menor instante futuro e nenhum outro cai entre `now` e ele", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 * DAY }),
        fc.integer({ min: 0, max: 6 }),
        (offset, n) => {
          const now = new Date(Date.parse("2026-11-30T00:00:00Z") + offset);
          const list = timeline(cfg, n, now);
          const next = nextReleaseAfter(list, now);
          const future = list.map((e) => e.releaseAt.getTime()).filter((t) => t > now.getTime());
          if (future.length === 0) return next === null;
          return next !== null && next.getTime() === Math.min(...future);
        },
      ),
    );
  });
});
