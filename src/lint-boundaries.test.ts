import path from "node:path";
import { ESLint } from "eslint";
import { beforeAll, describe, expect, it, vi } from "vitest";

// As fronteiras de `eslint.config.mjs` valem por serem testadas: aqui o ESLint de verdade lê o texto de
// um arquivo imaginário no lugar indicado e diz se a regra o recusa.
// Carregar a configuração do Next e o analisador do TypeScript leva alguns segundos, mais com a suíte
// inteira rodando em paralelo: o primeiro `lintText` aquece no `beforeAll`, que tem prazo próprio.
vi.setConfig({ testTimeout: 30_000 });

let eslint: ESLint;
beforeAll(async () => {
  eslint = new ESLint({ cwd: path.resolve(__dirname, "..") });
  await eslint.lintText("export const x = 1;\n", {
    filePath: path.resolve(__dirname, "fake-warmup.ts"),
  });
}, 120_000);

async function lint(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, {
    filePath: path.resolve(__dirname, "..", filePath),
  });
  return result!.messages.filter((m) => m.severity === 2).map((m) => `${m.ruleId}: ${m.message}`);
}

const refused = (messages: string[]) => messages.some((m) => m.includes("no-restricted"));

describe("src/core é puro", () => {
  it.each([
    ['import { cookies } from "next/headers";', "next"],
    ['import { useState } from "react";', "react"],
    ['import { db } from "@/server/db/client";', "o servidor"],
    ['import { eq } from "drizzle-orm";', "o banco"],
    ["export const t = Date.now();", "o relógio"],
    ["export const k = process.env.X;", "o ambiente"],
    ["export const r = Math.random();", "Math.random"],
    ["export const f = () => fetch('/x');", "fetch"],
  ])("recusa %s (%s)", async (code) => {
    expect(refused(await lint("src/core/fake.ts", code))).toBe(true);
  });

  it("aceita código puro", async () => {
    expect(
      await lint("src/core/fake.ts", "export const soma = (a: number, b: number) => a + b;\n"),
    ).toEqual([]);
  });
});

describe("src/server não toca a interface", () => {
  it.each([
    ['import { useState } from "react";'],
    ['import { Editor } from "@/components/editor/Editor";'],
    ['import Page from "@/app/page";'],
  ])("recusa %s", async (code) => {
    expect(refused(await lint("src/server/fake.ts", code))).toBe(true);
  });
});

describe("componentes só chegam ao servidor pelas views, e só os tipos", () => {
  it.each([
    ['import { db } from "@/server/db/client";'],
    ['import { getListenerPage } from "@/server/services/listener";'],
    ['import { toListenerView } from "@/server/views/listener";'],
    ['import { env } from "../../server/env";'],
    ['import { toListenerView } from "../../server/views/listener";'],
    ['import { getListenerPage } from "../../../src/server/services/listener";'],
  ])("recusa %s", async (code) => {
    expect(refused(await lint("src/components/listener/Fake.tsx", code))).toBe(true);
  });

  it.each([
    ['import type { ListenerView } from "@/server/views/listener";'],
    ['import type { ListenerView } from "../../server/views/listener";'],
    ['import { Icon } from "../icons/Icon";'],
    ['import { formatLead } from "./format";'],
  ])("aceita %s", async (code) => {
    expect(
      await lint("src/components/listener/Fake.tsx", `${code}\nexport const x = 1;\n`),
    ).toEqual([]);
  });
});

describe("as rotas do ouvinte só chegam aos dados por services e views", () => {
  // [arquivo, quantos "../" levam a `src/`]
  const surfaces: [string, number][] = [
    ["src/app/api/p/[slug]/fake.ts", 4],
    ["src/app/p/[slug]/fake.ts", 3],
    ["src/app/p/[slug]/fake.tsx", 3],
  ];

  it.each(
    surfaces.flatMap(([file, ups]) => [
      [file, 'import { findBySlug } from "@/server/repos/playlists";'],
      [file, 'import { db } from "@/server/db/client";'],
      [file, 'import { tracks } from "@/server/db/schema";'],
      [file, `import { findBySlug } from "${"../".repeat(ups)}server/repos/playlists";`],
      [file, `import { db } from "${"../".repeat(ups)}server/db/client";`],
    ]),
  )("%s recusa %s", async (file, code) => {
    expect(refused(await lint(file, code))).toBe(true);
  });

  it("aceita services, views e só o tipo do esquema", async () => {
    const code = [
      'import { getListenerPage } from "@/server/services/listener";',
      'import { toListenerView } from "@/server/views/listener";',
      'import type { Playlist } from "@/server/db/schema";',
      "export const x = 1;",
    ].join("\n");
    expect(await lint("src/app/api/p/[slug]/fake.ts", code)).toEqual([]);
  });

  it("os testes de integração podem semear pelo banco", async () => {
    const code = 'import { db } from "@/server/db/client";\nexport const x = 1;\n';
    expect(await lint("src/app/api/p/[slug]/fake.int.test.ts", code)).toEqual([]);
  });

  it("as outras rotas seguem livres para usar o banco", async () => {
    const code = 'import { db } from "@/server/db/client";\nexport const x = 1;\n';
    expect(await lint("src/app/api/health/fake.ts", code)).toEqual([]);
  });
});

describe("seededRandom é só de teste", () => {
  it.each([
    ["src/server/services/fake.ts", 'import { seededRandom } from "../../core/random";'],
    ["src/server/services/fake.ts", 'import { seededRandom } from "@/core/random";'],
    ["src/server/services/fake.ts", 'import { seededRandom as seeded } from "../../core/random";'],
    ["src/core/reveal/fake.ts", 'import { seededRandom } from "../random";'],
    ["src/app/api/fake.ts", 'import { cryptoRandom, seededRandom } from "@/core/random";'],
    ["src/components/editor/Fake.tsx", 'import { seededRandom } from "@/core/random";'],
    ["src/server/services/fake.ts", 'import * as random from "../../core/random";'],
  ])("%s recusa %s", async (file, code) => {
    expect(refused(await lint(file, code))).toBe(true);
  });

  it.each([
    ["src/server/services/fake.ts", 'import { cryptoRandom } from "../../core/random";'],
    ["src/server/services/fake.test.ts", 'import { seededRandom } from "../../core/random";'],
    ["src/server/test/fixtures.ts", 'import { seededRandom } from "../../core/random";'],
    ["src/core/reveal/fake.test.ts", 'import { seededRandom } from "../random";'],
  ])("%s aceita %s", async (file, code) => {
    expect(await lint(file, `${code}\nexport const x = 1;\n`)).toEqual([]);
  });
});
