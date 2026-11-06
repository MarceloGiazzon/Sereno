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

  // --- Checklist do M9 (07, T132 e T133): contas e convites ---------------------------------------------------------
  // Os itens que uma varredura do código resolve. Os demais têm teste próprio: o cabeçalho só com `displayName` em
  // `app/account-header.int.test.ts`, o último método de entrada em `app/api/me-api.int.test.ts`, as variáveis falsas em
  // produção em `server/env.test.ts`, o `GET` que não gasta nada em `app/c/[code]/invite-page.int.test.ts` e
  // `app/account-pages.test.ts`, só o hash no banco em `auth/sessions.int.test.ts` e `services/accounts.int.test.ts`,
  // os cabeçalhos das páginas com token em `server/security/next-config.test.ts`, e a forma da `ListenerView` e a
  // imagem genérica em `server/views/listener.test.ts` e `services/access.int.test.ts`.
  describe("checklist do M9 (contas e convites)", () => {
    // Tira os comentários, para o texto de um comentário não valer como código.
    const code = (file: string) =>
      read(file)
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");
    const at = (path: string) => sources.filter((f) => rel(f).includes(path));

    // O que é de conta, de convite ou de e-mail: rotas, páginas, serviços, e-mail e a sessão.
    const ACCOUNT_AREA = [
      "src/app/api/auth/",
      "src/app/api/me/",
      "src/app/api/c/",
      "src/app/api/edit/[token]/invites/",
      "src/app/api/edit/[token]/attach/",
      "src/app/conta/",
      "src/app/entrar/",
      "src/app/criar-conta/",
      "src/app/esqueci-senha/",
      "src/app/verificar-email/",
      "src/app/redefinir-senha/",
      "src/app/c/",
      "src/app/_lib/",
      "src/server/auth/",
      "src/server/mail/",
      "src/server/services/accounts.ts",
      "src/server/services/invites.ts",
      "src/server/services/access.ts",
      "src/server/repos/users.ts",
      "src/server/repos/sessions.ts",
      "src/server/repos/invites.ts",
    ];

    it("1. nenhuma rota de conta registra e-mail, senha ou token: o que se registra é só o tipo", () => {
      const files = ACCOUNT_AREA.flatMap(at);
      expect(files.length).toBeGreaterThan(30);
      const calls = files.flatMap((file) =>
        [...code(file).matchAll(/console\.\w+\([^)]*\)/g)].map((m) => `${rel(file)}: ${m[0]}`),
      );
      expect(calls.sort()).toEqual(
        [
          'src/app/_lib/after-response.ts: console.error("mail: falhou", { kind })',
          'src/app/api/auth/[provider]/callback/route.ts: console.error("oauth: falhou", { provider: provider.id })',
        ].sort(),
      );
    });

    it("1. nenhum erro cru vai para o log: o handle() registra o resumo (describeError), sem os valores da consulta", () => {
      const raw = sources.filter((f) =>
        /console\.(error|warn|log|info)\(\s*(err|error|e|caught|reason)\s*\)/.test(code(f)),
      );
      expect(raw.map(rel)).toEqual([]);
      expect(code(join(SRC, "server/http/errors.ts"))).toContain(
        'console.error("erro inesperado", describeError(err))',
      );
    });

    it("2. todo `next` que vem de fora passa por safeNextPath, direto ou no serviço", () => {
      const reader =
        /searchParams\.get\(["']next["']\)|params\.next\b|searchParams\)\.next\b|\bbody\.next\b|\binput\.next\b|\bcontext\.next\b/;
      const readers = sources.filter((f) => reader.test(code(f)));
      expect(readers.map(rel).sort()).toEqual(
        [
          "src/app/api/auth/[provider]/start/route.ts",
          "src/app/api/auth/verify/route.ts",
          "src/app/criar-conta/page.tsx",
          "src/app/entrar/page.tsx",
          "src/app/verificar-email/page.tsx",
          "src/server/services/accounts.ts",
        ].sort(),
      );
      // A rota de verificação só repassa o `next` do corpo ao serviço, que o limpa ao abrir a sessão.
      const forwards = new Set(["src/app/api/auth/verify/route.ts"]);
      for (const file of readers.filter((f) => !forwards.has(rel(f)))) {
        expect(code(file), rel(file)).toContain("safeNextPath(");
      }
      expect(code(join(SRC, "server/services/accounts.ts"))).toContain("next: safeNextPath(next)");
      // O link do e-mail leva o `next` também, e o limpa ao montar.
      expect(code(join(SRC, "server/mail/templates.ts"))).toContain("safeNextPath(next");
    });

    it("3. toda superfície do ouvinte pergunta quem pede (listenerWhoFrom) ou usa a prévia genérica, e o feed nunca", () => {
      const surfaces = [
        ...sources.filter((f) => /\/(route\.ts|page\.tsx|opengraph-image\.tsx)$/.test(f)),
      ].filter(
        (f) => /src\/app\/(api\/p|p)\//.test(rel(f)) || rel(f) === "src/app/api/reports/route.ts",
      );
      expect(surfaces.map(rel).sort()).toEqual(
        [
          "src/app/api/p/[slug]/push/route.ts",
          "src/app/api/p/[slug]/route.ts",
          "src/app/api/p/[slug]/start/route.ts",
          "src/app/api/p/[slug]/tracks/[position]/note/route.ts",
          "src/app/api/p/[slug]/tracks/[position]/reply/route.ts",
          "src/app/api/reports/route.ts",
          "src/app/p/[slug]/calendario.ics/route.ts",
          "src/app/p/[slug]/encarte/page.tsx",
          "src/app/p/[slug]/feed.xml/route.ts",
          "src/app/p/[slug]/opengraph-image.tsx",
          "src/app/p/[slug]/page.tsx",
        ].sort(),
      );
      for (const file of surfaces) {
        const name = rel(file);
        const text = code(file);
        if (name.endsWith("/feed.xml/route.ts")) {
          // O leitor de feed não leva cookie: o feed nunca pergunta quem pede, e o portão fechado vira 404 (D15).
          expect(text, name).not.toContain("listenerWhoFrom");
          expect(text, name).toContain('result.kind === "forbidden"');
        } else if (name.endsWith("/opengraph-image.tsx")) {
          expect(text, name).toContain("getSharePreview(");
          expect(text, name).not.toContain("listenerWhoFrom");
        } else {
          expect(text, name).toContain("listenerWhoFrom(");
        }
      }
    });
  });
});
