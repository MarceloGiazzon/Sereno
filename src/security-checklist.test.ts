import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Checklist de revisão de segurança de 07 (T55), os itens que uma varredura do código resolve.
// Os demais têm teste próprio: Referrer-Policy em `security/headers.int.test.ts`, relógio de teste
// em `server/clock.test.ts`, service worker em `components/listener/service-worker.test.ts`,
// imports dos componentes na regra de ESLint e vazamento em `e2e/anti-spoiler.spec.ts`.

const SRC = join(process.cwd(), "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const rel = (path: string) => relative(process.cwd(), path).split("\\").join("/");
const isTest = (path: string) => /\.test\.tsx?$/.test(path);
const sources = walk(SRC).filter((f) => /\.tsx?$/.test(f) && !isTest(f));
const read = (path: string) => readFileSync(path, "utf8");

describe("checklist de segurança (07)", () => {
  it("dangerouslySetInnerHTML só aparece para o script do tema, que é uma constante", () => {
    const hits = sources.filter((f) => read(f).includes("dangerouslySetInnerHTML"));
    expect(hits.map(rel)).toEqual(["src/app/layout.tsx"]);
    const lines = read(hits[0]!)
      .split("\n")
      .filter((l) => l.includes("dangerouslySetInnerHTML"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("{{ __html: THEME_INIT_SCRIPT }}");
  });

  it("as views não espalham objetos do banco (...track, ...note, ...playlist)", () => {
    const views = sources.filter((f) => rel(f).startsWith("src/server/views/"));
    expect(views.length).toBeGreaterThan(0);
    for (const file of views) {
      expect(read(file), rel(file)).not.toMatch(/\.\.\.(track|note|playlist)\b/);
    }
  });

  it("Math.random não aparece fora dos testes", () => {
    const hits = sources.filter((f) =>
      /Math\.random/.test(read(f).replace(/\/\*[\s\S]*?\*\//g, "")),
    );
    expect(hits.map(rel)).toEqual([]);
  });

  describe("rotas da API", () => {
    const routes = sources.filter((f) => /\/route\.ts$/.test(f));
    const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE"];
    // O health check devolve 503 com o próprio corpo, não recebe entrada e não precisa de handle().
    const WITHOUT_HANDLE = new Set(["src/app/api/health/route.ts"]);

    it("existem rotas para varrer", () => {
      expect(routes.length).toBeGreaterThanOrEqual(15);
    });

    for (const file of routes) {
      const name = rel(file);
      const code = read(file);
      const exported = METHODS.filter((m) =>
        new RegExp(`export (const|async function) ${m}\\b`).test(code),
      );

      it(`${name}: exporta algum método`, () => {
        expect(exported.length).toBeGreaterThan(0);
      });

      it(`${name}: todo método passa por handle()`, () => {
        if (WITHOUT_HANDLE.has(name)) return;
        for (const method of exported) {
          expect(code, method).toMatch(new RegExp(`export const ${method} = handle\\(`));
        }
      });

      it(`${name}: método que muda dados recusa pedido de outro site e valida o corpo`, () => {
        if (!name.startsWith("src/app/api/")) return;
        const body = code.includes("readJson(");
        for (const method of exported.filter((m) => m !== "GET")) {
          // Cada handler de escrita começa por rejectCrossSite (Sec-Fetch-Site).
          const start = code.indexOf(`export const ${method} = handle(`);
          const next = METHODS.map((m) => code.indexOf(`export const ${m} = handle(`, start + 1))
            .filter((i) => i > start)
            .sort((a, b) => a - b)[0];
          expect(code.slice(start, next ?? undefined), method).toContain(
            "rejectCrossSite(request)",
          );
        }
        // Quem lê um corpo o lê por readJson(request, schema), nunca por request.json() solto.
        expect(code, "request.json").not.toMatch(/request\.json\(\)/);
        expect(code, "request.text").not.toMatch(/request\.text\(\)/);
        if (exported.some((m) => ["POST", "PATCH", "PUT"].includes(m)) && !body) {
          // Sem corpo: só vale para ações sem entrada (publicar, iniciar), que não leem o pedido.
          expect(code).not.toMatch(/request\.(json|formData|text)/);
        }
      });
    }
  });
});
