import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Sobe o servidor de produção de verdade (o mesmo `server.js` da imagem Docker) e confere o que ele
// responde. O `headers()` do next.config só prova o que foi declarado; só o servidor mostra o que chega ao
// navegador, e o `next dev` troca o Cache-Control, então não serve para isto.
const ROOT = path.resolve(import.meta.dirname, "../../..");
const STANDALONE = path.join(ROOT, ".next/standalone");
const run = promisify(execFile);

// Marcadores que não existem em nenhum lugar do código: se aparecerem no log, vieram do pedido.
const EDIT_TOKEN = "TOKENSECRETOtokensecretoTOKENSECRETOtokensecreto";

let server: ChildProcess;
let baseUrl: string;
let output = "";

function serverEnv(port: number): NodeJS.ProcessEnv {
  return {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    NODE_ENV: "production", // o vitest usa "test", e o build de produção não aceita isso
    NEXT_TELEMETRY_DISABLED: "1",
    DATABASE_URL: process.env.DATABASE_URL,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    RUN_MIGRATIONS_ON_START: "0",
    INTERNAL_SCHEDULER: "0",
  };
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as { port: number };
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function waitUntilHealthy(child: ChildProcess) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null)
      throw new Error(`o servidor encerrou (${child.exitCode}):\n${output}`);
    try {
      if ((await fetch(`${baseUrl}/api/health`)).status === 200) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`o servidor não respondeu em 30 s:\n${output}`);
}

beforeAll(async () => {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  await run(process.execPath, [path.join(ROOT, "node_modules/next/dist/bin/next"), "build"], {
    cwd: ROOT,
    env: serverEnv(port),
    maxBuffer: 16 * 1024 * 1024,
  });
  server = spawn(process.execPath, ["server.js"], { cwd: STANDALONE, env: serverEnv(port) });
  server.stdout?.on("data", (chunk) => (output += chunk));
  server.stderr?.on("data", (chunk) => (output += chunk));
  await waitUntilHealthy(server);
}, 240_000);

afterAll(async () => {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  await exited;
}, 15_000);

async function head(pathname: string) {
  const res = await fetch(`${baseUrl}${pathname}`, { redirect: "manual" });
  await res.arrayBuffer();
  return res;
}

describe("cabeçalhos do servidor de produção", () => {
  // As rotas /e/** ainda não existem (T35): o 404 também precisa levar os cabeçalhos, que é o que impede
  // o token de vazar por Referer de uma página de erro.
  it.each(["/e/x", "/e/x/previa", `/e/${EDIT_TOKEN}`])(
    "%s: não vaza o token, não indexa, não guarda",
    async (p) => {
      const res = await head(p);
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      const cache = res.headers.get("cache-control") ?? "";
      expect(cache).toContain("private");
      expect(cache).toContain("no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    },
  );

  it.each(["/p/x", "/p/x/calendario.ics", "/p/x/opengraph-image"])(
    "%s: não listada, mas com a origem no Referer",
    async (p) => {
      const res = await head(p);
      expect(res.headers.get("x-robots-tag")).toBe("noindex");
      expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    },
  );

  it("o resto do site não herda a política de /e/** nem o noindex", async () => {
    for (const p of ["/", "/api/health"]) {
      const res = await head(p);
      expect(res.headers.get("referrer-policy"), p).toBeNull();
      expect(res.headers.get("x-robots-tag"), p).toBeNull();
      expect(res.headers.get("x-content-type-options"), p).toBe("nosniff");
      expect(res.headers.get("permissions-policy"), p).toBe(
        "camera=(), microphone=(), geolocation=()",
      );
      expect(res.headers.get("x-frame-options"), p).toBe("SAMEORIGIN");
      expect(res.headers.get("content-security-policy"), p).toContain("frame-ancestors 'self'");
    }
  });

  it("não anuncia o framework", async () => {
    expect((await head("/")).headers.get("x-powered-by")).toBeNull();
  });
});

describe("log do servidor de produção", () => {
  it("não registra o token de edição de nenhum pedido", async () => {
    const edit = `${baseUrl}/api/edit/${EDIT_TOKEN}`;
    await head(`/e/${EDIT_TOKEN}`);
    await head(`/e/${EDIT_TOKEN}/previa?x=1`);
    await fetch(edit);
    await fetch(`${edit}/tracks`, { method: "POST", body: "{}" });
    await fetch(edit, { method: "PATCH", body: "{}" });
    await fetch(edit, { method: "PATCH", body: "{ quebrado" }); // erro de validação
    await fetch(edit, { method: "DELETE" });
    await fetch(`${edit}/tracks/order`, { method: "PUT", body: "[]" });
    await new Promise((resolve) => setTimeout(resolve, 300)); // o log sai de forma assíncrona

    expect(output).toContain("Ready"); // o que estamos lendo é mesmo o log do servidor
    expect(output).not.toContain(EDIT_TOKEN);
    expect(output).not.toContain(EDIT_TOKEN.slice(0, 12));
  });
});
