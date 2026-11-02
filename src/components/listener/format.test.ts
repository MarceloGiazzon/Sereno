import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import {
  createListenerFormat,
  formatLead,
  introSeen,
  isLatestToday,
  isTomorrowLabel,
  langLabel,
  nextDay,
} from "./format";

const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();

describe("nextDay", () => {
  it.each([
    ["2026-12-01", "2026-12-02"],
    ["2026-12-31", "2027-01-01"],
    ["2026-02-28", "2026-03-01"],
    ["2028-02-28", "2028-02-29"],
    ["2028-02-29", "2028-03-01"],
  ])("%s → %s", (from, to) => {
    expect(nextDay(from)).toBe(to);
  });
});

describe("createListenerFormat (pt-BR, America/Sao_Paulo, agora = 02/12 às 09:00 locais)", () => {
  const fmt = createListenerFormat("pt-BR", "America/Sao_Paulo", "2026-12-02T12:00:00Z");

  it("formata hora e datas no fuso da playlist, não no do servidor", () => {
    // 11:00Z são 08:00 em São Paulo (UTC−3).
    expect(fmt.time("2026-12-03T11:00:00Z")).toBe("8:00");
    expect(fmt.date("2026-12-03T11:00:00Z")).toBe("3 de dez.");
    expect(fmt.weekdayDate("2026-12-03T11:00:00Z")).toBe("qui., 3 de dez.");
    // 01:00Z do dia 4 ainda é noite do dia 3 em São Paulo.
    expect(fmt.date("2026-12-04T01:00:00Z")).toBe("3 de dez.");
    expect(fmt.time("2026-12-04T01:00:00Z")).toBe("22:00");
  });

  it("a língua muda o texto", () => {
    const en = createListenerFormat("en", "America/Sao_Paulo", "2026-12-02T12:00:00Z");
    expect(en.date("2026-12-03T11:00:00Z")).toBe("Dec 3");
  });

  it("isTomorrow compara datas locais: amanhã é o dia seguinte ao de agora no fuso da playlist", () => {
    expect(fmt.isTomorrow("2026-12-03T11:00:00Z")).toBe(true); // 03/12 08:00
    expect(fmt.isTomorrow("2026-12-03T02:59:59Z")).toBe(false); // 02/12 23:59:59 ainda é hoje
    expect(fmt.isTomorrow("2026-12-03T03:00:00Z")).toBe(true); // 03/12 00:00
    expect(fmt.isTomorrow("2026-12-04T02:59:59Z")).toBe(true); // 03/12 23:59:59
    expect(fmt.isTomorrow("2026-12-04T03:00:00Z")).toBe(false); // 04/12 00:00
    expect(fmt.isTomorrow("2026-12-02T12:00:00Z")).toBe(false); // agora
  });

  it("o dia de agora também vem do fuso: 01:00Z já é a noite do dia anterior", () => {
    const night = createListenerFormat("pt-BR", "America/Sao_Paulo", "2026-12-03T01:00:00Z");
    // Agora são 22:00 de 02/12 em São Paulo, então 03/12 08:00 (11:00Z) é amanhã...
    expect(night.isTomorrow("2026-12-03T11:00:00Z")).toBe(true);
    // ...e 02/12 23:00 (02:00Z de 03/12) ainda é hoje, embora a data UTC seja a mesma de agora.
    expect(night.isTomorrow("2026-12-03T02:00:00Z")).toBe(false);
  });

  it("em fuso com horário de verão, o dia seguinte continua sendo o dia do calendário", () => {
    // Em Nova York o horário de verão acabou em 01/11/2026: esse dia tem 25 h.
    const ny = createListenerFormat("pt-BR", "America/New_York", "2026-11-01T04:00:00Z");
    expect(ny.isTomorrow("2026-11-02T13:00:00Z")).toBe(true); // 02/11 08:00 EST
    expect(ny.isTomorrow("2026-11-01T23:30:00Z")).toBe(false); // 01/11 18:30 EST
    expect(ny.isTomorrow("2026-11-03T05:00:00Z")).toBe(false); // 03/11 00:00 EST
  });

  it("msUntil conta a partir do agora do servidor e fica negativo no passado", () => {
    expect(fmt.msUntil("2026-12-02T13:00:00Z")).toBe(HOUR);
    expect(fmt.msUntil("2026-12-02T11:00:00Z")).toBe(-HOUR);
  });
});

describe("isLatestToday", () => {
  const d1 = Date.UTC(2026, 11, 1, 11);
  const days = [d1, d1 + 24 * HOUR, d1 + 48 * HOUR].map(iso);

  it("havendo próxima faixa, é sempre hoje", () => {
    expect(isLatestToday(days, 0, iso(d1 + 23 * HOUR))).toBe(true);
    expect(isLatestToday(days, 1, iso(d1 + 47 * HOUR + 59_000))).toBe(true);
  });

  it("playlist completa: hoje até o fim do intervalo entre as duas últimas liberações", () => {
    expect(isLatestToday(days, 2, iso(d1 + 48 * HOUR))).toBe(true);
    expect(isLatestToday(days, 2, iso(d1 + 71 * HOUR))).toBe(true);
    expect(isLatestToday(days, 2, iso(d1 + 72 * HOUR))).toBe(false);
    expect(isLatestToday(days, 2, iso(d1 + 200 * HOUR))).toBe(false);
  });

  it("com um só dia na playlist, o dia tem 24 h", () => {
    expect(isLatestToday([iso(d1)], 0, iso(d1 + 23 * HOUR))).toBe(true);
    expect(isLatestToday([iso(d1)], 0, iso(d1 + 24 * HOUR))).toBe(false);
  });

  it("dias curtos (modo de teste): vale o intervalo real", () => {
    const short = [d1, d1 + 300_000].map(iso);
    expect(isLatestToday(short, 1, iso(d1 + 300_000 + 299_000))).toBe(true);
    expect(isLatestToday(short, 1, iso(d1 + 300_000 + 301_000))).toBe(false);
  });
});

describe("isTomorrowLabel (faltam menos de 24 h e a data local é a de amanhã)", () => {
  // 02/12 08:00 locais.
  const at = (nowIso: string) => createListenerFormat("pt-BR", "America/Sao_Paulo", nowIso);

  it("amanhã de manhã, daqui a menos de 24 h", () => {
    expect(isTomorrowLabel(at("2026-12-02T19:00:00Z"), "2026-12-03T11:00:00Z")).toBe(true);
  });

  it("menos de 24 h mas ainda hoje no fuso da playlist: Próxima", () => {
    // Agora 00:30 locais, libera às 23:00 do mesmo dia (22 h 30 min).
    expect(isTomorrowLabel(at("2026-12-02T03:30:00Z"), "2026-12-03T02:00:00Z")).toBe(false);
  });

  it("amanhã, mas 24 h ou mais adiante: Próxima", () => {
    // Agora 08:00 locais; libera amanhã às 09:00 (25 h).
    expect(isTomorrowLabel(at("2026-12-02T11:00:00Z"), "2026-12-03T12:00:00Z")).toBe(false);
    // Exatamente 24 h também não é "menos de 24 h".
    expect(isTomorrowLabel(at("2026-12-02T11:00:00Z"), "2026-12-03T11:00:00Z")).toBe(false);
  });

  it("daqui a vários dias: Próxima", () => {
    expect(isTomorrowLabel(at("2026-12-02T12:00:00Z"), "2026-12-06T11:00:00Z")).toBe(false);
  });
});

describe("langLabel", () => {
  it("usa só o idioma, em maiúsculas", () => {
    expect(langLabel("es")).toBe("ES");
    expect(langLabel("pt-BR")).toBe("PT");
    expect(langLabel("en-us")).toBe("EN");
  });

  it("não quebra com texto estranho", () => {
    expect(langLabel("")).toBe("");
  });
});

describe("formatLead (com quanta antecedência o bilhete aparece)", () => {
  const t = createT("pt-BR");
  it("horas ou minutos só quando são exatos; senão, segundos", () => {
    expect(formatLead(86_400_000, t)).toBe("24 h");
    expect(formatLead(3_600_000, t)).toBe("1 h");
    expect(formatLead(300_000, t)).toBe("5 min");
    expect(formatLead(5_400_000, t)).toBe("90 min");
    expect(formatLead(60_000, t)).toBe("1 min");
    expect(formatLead(90_000, t)).toBe("90 s");
  });
  it("nunca negativo nem quebrado", () => {
    expect(formatLead(-5, t)).toBe("0 s");
    expect(formatLead(299_999.6, t)).toBe("5 min");
  });
});

describe("introSeen (T83)", () => {
  it.each([
    ["fixed", 0, false],
    ["fixed", 1, false],
    ["fixed", 2, true],
    ["fixed", 12, true],
    ["per_listener", 0, true],
    ["per_listener", 1, true],
  ] as const)("%s com %i liberadas → %s", (calendarMode, releasedCount, seen) => {
    expect(introSeen({ calendarMode, releasedCount })).toBe(seen);
  });
});
