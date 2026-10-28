import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  HttpError,
  forbidden,
  gone,
  handle,
  inviteRequired,
  limit,
  linkUnreachable,
  linkUnsupported,
  locked,
  notFound,
  rateLimited,
  validation,
} from "./errors";

afterEach(() => {
  vi.restoreAllMocks();
});

const body = async (response: Response) => (await response.json()) as Record<string, unknown>;

describe("os erros da tabela de 05-api.md", () => {
  it.each([
    [validation("x"), 400, "VALIDATION"],
    [forbidden(), 403, "FORBIDDEN"],
    [inviteRequired(), 403, "INVITE_REQUIRED"],
    [notFound(), 404, "NOT_FOUND"],
    [gone(), 410, "GONE"],
    [locked("x"), 409, "LOCKED"],
    [limit("x"), 409, "LIMIT"],
    [linkUnsupported("x"), 422, "LINK_UNSUPPORTED"],
    [linkUnreachable("x"), 502, "LINK_UNREACHABLE"],
    [rateLimited(7), 429, "RATE_LIMITED"],
  ])("%#: HTTP %i, código %s", (error, status, code) => {
    expect(error).toBeInstanceOf(HttpError);
    expect(error.status).toBe(status);
    expect(error.code).toBe(code);
  });

  it("rateLimited leva o Retry-After", () => {
    expect(rateLimited(42).headers).toEqual({ "Retry-After": "42" });
  });
});

describe("handle", () => {
  it("devolve a resposta da função sem mexer nela", async () => {
    const response = Response.json({ ok: true }, { status: 201, headers: { "X-Teste": "1" } });
    const result = await handle(async () => response)();
    expect(result).toBe(response);
  });

  it("repassa os argumentos", async () => {
    const handler = handle(async (a: number, b: string) => Response.json({ a, b }));
    expect(await body(await handler(7, "x"))).toEqual({ a: 7, b: "x" });
  });

  it("HttpError vira o formato único, sem cache", async () => {
    const response = await handle(async () => {
      throw notFound();
    })();
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await body(response)).toEqual({
      error: { code: "NOT_FOUND", message: "Não encontrado." },
    });
  });

  it("os detalhes do erro vão no corpo", async () => {
    const response = await handle(async () => {
      throw validation("Corpo inválido.", { campo: "título" });
    })();
    expect(await body(response)).toEqual({
      error: { code: "VALIDATION", message: "Corpo inválido.", details: { campo: "título" } },
    });
  });

  it("429 leva o Retry-After e continua sem cache", async () => {
    const response = await handle(async () => {
      throw rateLimited(90);
    })();
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("90");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("ZodError vira VALIDATION com os campos que falharam", async () => {
    const schema = z.object({ title: z.string().min(1), tracks: z.number().int() });
    const response = await handle(async () => {
      schema.parse({ title: "", tracks: "x" });
      return Response.json({});
    })();
    expect(response.status).toBe(400);
    const { error } = (await body(response)) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(error.code).toBe("VALIDATION");
    expect(Object.keys(error.details.fieldErrors).sort()).toEqual(["title", "tracks"]);
  });

  it("erro inesperado vira INTERNAL, registra no log e não expõe nada", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const secret = new Error("senha=hunter2 em /home/marcelo/segredo.ts");
    const response = await handle(async () => {
      throw secret;
    })();
    expect(response.status).toBe(500);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const text = JSON.stringify(await body(response));
    expect(text).toBe('{"error":{"code":"INTERNAL","message":"Erro interno."}}');
    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("stack");
    expect(spy).toHaveBeenCalledWith(secret);
  });

  it("até um valor que não é Error é tratado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(async () => {
      throw "texto solto";
    })();
    expect(response.status).toBe(500);
  });
});
