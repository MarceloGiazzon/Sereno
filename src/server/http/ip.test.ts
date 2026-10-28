import { describe, expect, it } from "vitest";
import { clientIp } from "./ip";

const headers = (init: Record<string, string>) => new Headers(init);

describe("clientIp", () => {
  it("usa o primeiro valor de x-forwarded-for", () => {
    expect(clientIp(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1, 10.0.0.2" }))).toBe(
      "203.0.113.7",
    );
  });

  it("ignora espaços em volta", () => {
    expect(clientIp(headers({ "x-forwarded-for": "  203.0.113.7  ,10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
  });

  it("aceita IPv6", () => {
    expect(clientIp(headers({ "x-forwarded-for": "2001:db8::1, 10.0.0.1" }))).toBe("2001:db8::1");
  });

  it("na falta de x-forwarded-for, usa x-real-ip", () => {
    expect(clientIp(headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
  });

  it("x-forwarded-for vazio cai em x-real-ip", () => {
    expect(
      clientIp(headers({ "x-forwarded-for": " , 10.0.0.1", "x-real-ip": "198.51.100.4" })),
    ).toBe("198.51.100.4");
  });

  it("x-forwarded-for tem prioridade sobre x-real-ip", () => {
    expect(
      clientIp(headers({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "198.51.100.4" })),
    ).toBe("203.0.113.7");
  });

  it('sem nenhum dos dois, devolve "unknown"', () => {
    expect(clientIp(new Headers())).toBe("unknown");
    expect(clientIp(headers({ "x-forwarded-for": "" }))).toBe("unknown");
  });

  it("corta valores absurdamente longos, para não virar chave gigante no limitador", () => {
    expect(clientIp(headers({ "x-forwarded-for": "9".repeat(5000) }))).toHaveLength(64);
  });
});
