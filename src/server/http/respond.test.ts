import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { resetEnvForTests } from "../env";
import { HttpError } from "./errors";
import {
  MAX_BODY_BYTES,
  NO_STORE,
  cacheUntil,
  isSlug,
  isUuid,
  json,
  listenerCookie,
  listenerCookieName,
  noContent,
  claimCookie,
  claimCookieName,
  readAllClaimTokens,
  readClaimToken,
  readJson,
  readListenerToken,
  readSessionToken,
  rejectCrossSite,
  SESSION_COOKIE,
} from "./respond";

function configure(publicUrl?: string) {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("PUBLIC_URL", publicUrl);
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", undefined);
  resetEnvForTests();
}

beforeEach(() => configure());
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

describe("json", () => {
  it("responde 200 com JSON e sem cache por padrão", async () => {
    const response = json({ a: 1 });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(NO_STORE).toBe("private, no-store");
    expect(await response.json()).toEqual({ a: 1 });
  });

  it("aceita status, Cache-Control e cabeçalhos próprios", () => {
    const response = json(
      {},
      { status: 201, cacheControl: "private, max-age=30", headers: { Vary: "Cookie" } },
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, max-age=30");
    expect(response.headers.get("vary")).toBe("Cookie");
  });

  it("nenhuma resposta nossa usa `public`", () => {
    expect(json({}).headers.get("cache-control")).not.toContain("public");
  });
});

describe("isSlug", () => {
  it.each(["doze-cancoes-k7qx9m2p", "rascunho-abc23456", "a", "x".repeat(80), "2026"])(
    "%s é slug",
    (slug) => {
      expect(isSlug(slug)).toBe(true);
    },
  );

  it.each([
    "",
    "-comeca-com-hifen",
    "Maiuscula",
    "com espaço",
    "com/barra",
    "acentuação",
    "x".repeat(81),
    "a;b",
    "a=b",
    "a%20b",
    "..",
    "a\nb",
  ])("%j não é slug", (slug) => {
    expect(isSlug(slug)).toBe(false);
  });
});

describe("cookie do ouvinte", () => {
  const token = "k7Qx9mPz2LwRa1B2c3D4e5F6";
  const headers = (cookie?: string) => new Headers(cookie ? { cookie } : {});

  it("o nome é sereno_l_<slug>", () => {
    expect(listenerCookieName("minha-lista")).toBe("sereno_l_minha-lista");
  });

  it("lê o token do cabeçalho Cookie", () => {
    expect(readListenerToken(headers(`sereno_l_minha-lista=${token}`), "minha-lista")).toBe(token);
  });

  it("acha o cookie certo no meio de outros", () => {
    const cookie = `a=1; sereno_l_outra=XXXXXXXXXXXXXXXXXXXXXXXX; sereno_l_minha-lista=${token}; b=2`;
    expect(readListenerToken(headers(cookie), "minha-lista")).toBe(token);
    expect(readListenerToken(headers(cookie), "outra")).toBe("XXXXXXXXXXXXXXXXXXXXXXXX");
  });

  it("o cookie de uma playlist não vale em outra", () => {
    expect(readListenerToken(headers(`sereno_l_minha-lista=${token}`), "outra")).toBeUndefined();
  });

  it("um nome que só termina igual não conta", () => {
    expect(
      readListenerToken(headers(`xsereno_l_minha-lista=${token}`), "minha-lista"),
    ).toBeUndefined();
    expect(
      readListenerToken(headers(`sereno_l_minha-lista-2=${token}`), "minha-lista"),
    ).toBeUndefined();
  });

  it("sem cookie, vazio ou sem valor: undefined", () => {
    expect(readListenerToken(headers(), "minha-lista")).toBeUndefined();
    expect(readListenerToken(headers("sereno_l_minha-lista="), "minha-lista")).toBeUndefined();
    expect(readListenerToken(headers("lixo"), "minha-lista")).toBeUndefined();
  });

  it("slug fora do formato nem é procurado", () => {
    expect(readListenerToken(headers(`sereno_l_Ab=${token}`), "Ab")).toBeUndefined();
  });

  it("Set-Cookie: HttpOnly, SameSite=Lax, Path=/ e um ano, sem Secure em http", () => {
    const cookie = listenerCookie("minha-lista", token);
    expect(cookie).toBe(
      `sereno_l_minha-lista=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`,
    );
    expect(cookie).not.toContain("Secure");
  });

  it("Set-Cookie ganha Secure quando PUBLIC_URL é https", () => {
    configure("https://sereno.example.com");
    expect(listenerCookie("minha-lista", token)).toMatch(/; Secure$/);
  });
});

describe("cookie do aparelho que abriu um convite (T128)", () => {
  const token = "k7Qx9mPz2LwRa1B2c3D4e5F6";

  it("Set-Cookie: sereno_i_<slug>, HttpOnly, SameSite=Lax, Path=/ e um ano, sem Secure em http", () => {
    const cookie = claimCookie("minha-lista", token);
    expect(cookie).toBe(
      `sereno_i_minha-lista=${token}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`,
    );
    expect(cookie).not.toContain("Secure");
  });

  it("ganha Secure quando PUBLIC_URL é https", () => {
    configure("https://sereno.example.com");
    expect(claimCookie("minha-lista", token)).toMatch(/; Secure$/);
  });

  it("o nome é o mesmo que o portão lê", () => {
    expect(claimCookie("a-aaaa1111", token).startsWith(`${claimCookieName("a-aaaa1111")}=`)).toBe(
      true,
    );
  });
});

describe("cacheUntil", () => {
  const now = new Date("2026-12-01T12:00:00.000Z");
  const after = (ms: number) => new Date(now.getTime() + ms).toISOString();

  it.each([
    ["500 ms", 500, "private, max-age=1"],
    ["1 s", 1_000, "private, max-age=1"],
    ["1,5 s arredonda para cima", 1_500, "private, max-age=2"],
    ["90 s", 90_000, "private, max-age=90"],
    ["299 s", 299_000, "private, max-age=299"],
    ["300 s", 300_000, "private, max-age=300"],
    ["301 s fica em 300", 301_000, "private, max-age=300"],
    ["um dia fica em 300", 86_400_000, "private, max-age=300"],
  ])("daqui a %s", (_name, ms, expected) => {
    expect(cacheUntil(after(ms), now)).toBe(expected);
  });

  it("instante que já passou (ou agora) vale 1 s, nunca 0 nem negativo", () => {
    expect(cacheUntil(after(0), now)).toBe("private, max-age=1");
    expect(cacheUntil(after(-5_000), now)).toBe("private, max-age=1");
    expect(cacheUntil(after(-86_400_000), now)).toBe("private, max-age=1");
  });

  it("sem instante, ou com um instante inválido, sem cache", () => {
    expect(cacheUntil(null, now)).toBe(NO_STORE);
    expect(cacheUntil(undefined, now)).toBe(NO_STORE);
    expect(cacheUntil("", now)).toBe(NO_STORE);
    expect(cacheUntil("amanhã", now)).toBe(NO_STORE);
  });

  it("nunca é public", () => {
    for (const ms of [-1, 0, 1, 300_000, 9e9])
      expect(cacheUntil(after(ms), now)).not.toContain("public");
  });
});

describe("noContent", () => {
  it("204 sem corpo e sem cache", async () => {
    const response = noContent();
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.text()).toBe("");
  });
});

describe("rejectCrossSite", () => {
  const withHeader = (value?: string) =>
    new Request("http://127.0.0.1:3000/x", {
      method: "POST",
      headers: value === undefined ? {} : { "sec-fetch-site": value },
    });

  it("pedido de outro site: 403 FORBIDDEN", () => {
    expect(() => rejectCrossSite(withHeader("cross-site"))).toThrow(HttpError);
    try {
      rejectCrossSite(withHeader("cross-site"));
    } catch (error) {
      expect(error).toMatchObject({ status: 403, code: "FORBIDDEN" });
    }
  });

  it.each([undefined, "same-origin", "same-site", "none"])("%s passa", (value) => {
    expect(() => rejectCrossSite(withHeader(value))).not.toThrow();
  });
});

describe("readJson", () => {
  const schema = z.strictObject({ a: z.number().optional(), b: z.string().optional() });
  const post = (body?: BodyInit | null, headers: Record<string, string> = {}) =>
    new Request("http://127.0.0.1:3000/x", { method: "POST", body, headers });
  const fails = async (promise: Promise<unknown>) => {
    const error = await promise.then(
      () => null,
      (caught: unknown) => caught,
    );
    expect(error).not.toBeNull();
    return error;
  };

  it("lê o JSON e valida com o esquema", async () => {
    expect(await readJson(post('{"a":1,"b":"x"}'), schema)).toEqual({ a: 1, b: "x" });
  });

  it("corpo vazio, ausente ou só de espaços vale como {}", async () => {
    expect(await readJson(post(), schema)).toEqual({});
    expect(await readJson(post(""), schema)).toEqual({});
    expect(await readJson(post(" \n "), schema)).toEqual({});
  });

  it("JSON quebrado: 400 VALIDATION", async () => {
    for (const body of ["{", "não é json", '{"a":1,}', "undefined"]) {
      expect(await fails(readJson(post(body), schema)), body).toMatchObject({
        status: 400,
        code: "VALIDATION",
      });
    }
  });

  it("o que o esquema recusa vira ZodError (o handle() o transforma em 400)", async () => {
    for (const body of ['{"a":"1"}', '{"z":1}', "[]", "null", "42", '"texto"']) {
      expect(await fails(readJson(post(body), schema)), body).toBeInstanceOf(z.ZodError);
    }
  });

  it("corpo grande demais: 400, pelo cabeçalho ou pelo que chegou de fato", async () => {
    const big = JSON.stringify({ b: "x".repeat(MAX_BODY_BYTES) });
    expect(await fails(readJson(post(big), schema))).toMatchObject({ status: 400 });
    // Sem Content-Length confiável: um fluxo que passa do teto também é cortado.
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(64 * 1024).fill(0x20));
      },
    });
    const streamed = new Request("http://127.0.0.1:3000/x", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit);
    expect(await fails(readJson(streamed, schema))).toMatchObject({
      status: 400,
      code: "VALIDATION",
    });
  });

  it("Content-Length acima do teto: 400 sem ler o corpo", async () => {
    const stream = new ReadableStream<Uint8Array>({
      pull() {
        throw new Error("o corpo não devia ser lido");
      },
    });
    const request = new Request("http://127.0.0.1:3000/x", {
      method: "POST",
      body: stream,
      headers: { "content-length": String(MAX_BODY_BYTES + 1) },
      duplex: "half",
    } as RequestInit);
    expect(await fails(readJson(request, schema))).toMatchObject({
      status: 400,
      code: "VALIDATION",
    });
  });

  it("o teto cabe o maior PATCH legítimo (3 textos de 10.000 caracteres de 4 bytes)", async () => {
    const text = "😀".repeat(10_000);
    const body = JSON.stringify({ b: text + text + text });
    expect(Buffer.byteLength(body)).toBeLessThan(MAX_BODY_BYTES);
    expect(await readJson(post(body), schema)).toEqual({ b: text + text + text });
  });

  it("bytes que não são UTF-8 não derrubam: viram U+FFFD", async () => {
    const bytes = new Uint8Array([...Buffer.from('{"b":"'), 0xff, 0xfe, ...Buffer.from('"}')]);
    expect(await readJson(post(bytes), schema)).toEqual({ b: "\uFFFD\uFFFD" });
  });
});

describe("isUuid", () => {
  it("aceita um uuid, em qualquer caixa", () => {
    expect(isUuid("6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11")).toBe(true);
    expect(isUuid("6F1C1D4E-0B1A-4F5E-9C1A-2B7D9A0E3F11")).toBe(true);
    expect(isUuid("00000000-0000-4000-8000-000000000000")).toBe(true);
  });

  it("recusa o que não tem o formato, inclusive com lixo nas pontas", () => {
    for (const id of [
      "",
      "abc",
      "6f1c1d4e0b1a4f5e9c1a2b7d9a0e3f11",
      "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f1",
      "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f111",
      "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f1g",
      " 6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11",
      "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11\n",
      "6f1c1d4e-0b1a-4f5e-9c1a-2b7d9a0e3f11/../x",
    ]) {
      expect(isUuid(id), JSON.stringify(id)).toBe(false);
    }
  });
});

describe("cookies da conta (M9)", () => {
  const token = "k7Qx9mPz2LwRa1B2c3D4e5F6";
  const other = "Zz9Yy8Xx7Ww6Vv5Uu4Tt3Ss2";
  const headers = (cookie?: string) => new Headers(cookie ? { cookie } : {});

  describe("readSessionToken", () => {
    it("o nome é sereno_session e o token vem do cabeçalho Cookie", () => {
      expect(SESSION_COOKIE).toBe("sereno_session");
      expect(readSessionToken(headers(`a=1; sereno_session=${token}; b=2`))).toBe(token);
    });

    it("só vale com a forma de um token: o resto nem vai ao banco", () => {
      expect(readSessionToken(headers("sereno_session=curto"))).toBeUndefined();
      expect(readSessionToken(headers(`sereno_session=${token}x`))).toBeUndefined();
      expect(readSessionToken(headers("sereno_session=' or 1=1 --"))).toBeUndefined();
      expect(readSessionToken(headers(`sereno_session=${token.slice(0, 23)}-`))).toBeUndefined();
    });

    it("sem cookie, vazio ou de outro nome: undefined", () => {
      expect(readSessionToken(headers())).toBeUndefined();
      expect(readSessionToken(headers("sereno_session="))).toBeUndefined();
      expect(readSessionToken(headers(`xsereno_session=${token}`))).toBeUndefined();
      expect(readSessionToken(headers(`sereno_sessions=${token}`))).toBeUndefined();
    });
  });

  describe("readClaimToken", () => {
    it("o nome é sereno_i_<slug>", () => {
      expect(claimCookieName("minha-lista")).toBe("sereno_i_minha-lista");
    });

    it("lê o token do aparelho desta playlist, e só dela", () => {
      const cookie = `sereno_i_outra=${other}; sereno_i_minha-lista=${token}`;
      expect(readClaimToken(headers(cookie), "minha-lista")).toBe(token);
      expect(readClaimToken(headers(cookie), "outra")).toBe(other);
      expect(readClaimToken(headers(cookie), "terceira")).toBeUndefined();
    });

    it("token fora da forma, slug fora da forma e cookie do ouvinte não valem", () => {
      expect(readClaimToken(headers("sereno_i_minha-lista=curto"), "minha-lista")).toBeUndefined();
      expect(readClaimToken(headers(`sereno_i_Ab=${token}`), "Ab")).toBeUndefined();
      expect(
        readClaimToken(headers(`sereno_l_minha-lista=${token}`), "minha-lista"),
      ).toBeUndefined();
      expect(readClaimToken(headers(), "minha-lista")).toBeUndefined();
    });
  });

  describe("readAllClaimTokens", () => {
    it("junta os tokens de todas as playlists, sem repetir", () => {
      const cookie = `a=1; sereno_i_um=${token}; sereno_i_dois=${other}; sereno_i_tres=${token}; sereno_l_um=${other}`;
      expect(readAllClaimTokens(headers(cookie))).toEqual([token, other]);
    });

    it("ignora o que não tem a forma de um token, e o cookie do ouvinte e da sessão", () => {
      const cookie = `sereno_i_um=curto; sereno_i_dois=; sereno_i_tres=${token}x; sereno_session=${other}; sereno_l_x=${other}`;
      expect(readAllClaimTokens(headers(cookie))).toEqual([]);
      expect(readAllClaimTokens(headers())).toEqual([]);
    });

    it("no máximo 50", () => {
      const parts = Array.from({ length: 120 }, (_, i) => {
        const value = String(i).padStart(24, "a");
        return `sereno_i_p${i}=${value}`;
      });
      const tokens = readAllClaimTokens(headers(parts.join("; ")));
      expect(tokens).toHaveLength(50);
      expect(tokens[0]).toBe("a".repeat(23) + "0");
    });
  });
});
