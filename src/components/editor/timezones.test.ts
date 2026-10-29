import { describe, expect, it } from "vitest";
import { isValidTimezone } from "@/core/calendar";
import { TIMEZONES, timezoneOptions } from "./timezones";

describe("TIMEZONES", () => {
  it("todos são nomes IANA que o servidor aceita", () => {
    for (const { id } of TIMEZONES) expect(isValidTimezone(id), id).toBe(true);
  });

  it("sem repetição, e o primeiro é Brasília (o padrão)", () => {
    expect(new Set(TIMEZONES.map((z) => z.id)).size).toBe(TIMEZONES.length);
    expect(TIMEZONES[0]!.id).toBe("America/Sao_Paulo");
  });
});

describe("timezoneOptions", () => {
  it("o rótulo traz a cidade e o nome IANA; UTC fica só UTC", () => {
    const options = timezoneOptions("America/Sao_Paulo");
    expect(options[0]).toEqual({ id: "America/Sao_Paulo", label: "Brasília (America/Sao_Paulo)" });
    expect(options.find((o) => o.id === "UTC")!.label).toBe("UTC");
  });

  it("um fuso da lista não é repetido", () => {
    expect(timezoneOptions("Europe/Lisbon")).toHaveLength(TIMEZONES.length);
  });

  it("um fuso de fora entra no início, para continuar selecionável", () => {
    const options = timezoneOptions("Pacific/Auckland");
    expect(options).toHaveLength(TIMEZONES.length + 1);
    expect(options[0]).toEqual({ id: "Pacific/Auckland", label: "Pacific/Auckland" });
  });
});
