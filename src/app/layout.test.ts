import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "@/server/env";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

import { generateMetadata } from "./layout";
import manifest from "./manifest";

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://sereno:sereno@127.0.0.1:5432/sereno");
  vi.stubEnv("PUBLIC_URL", "https://sereno.example.com");
  resetEnvForTests();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvForTests();
});

const inPublic = (url: string) => existsSync(path.join(process.cwd(), "public", url));

describe("os ícones do site", () => {
  it("o layout declara o ícone da aba (SVG e PNG) e o do iPhone, e cada arquivo existe em public/", async () => {
    // Sem `<link rel="icon">` o navegador pede /favicon.ico a cada primeira visita: um 404 no console (que derruba a nota de
    // boas práticas do Lighthouse) e uma aba sem ícone.
    const { icons } = await generateMetadata();
    const declared = icons as {
      icon: { url: string; type: string }[];
      apple: { url: string; type: string }[];
    };
    expect(declared.icon.map((icon) => icon.type)).toEqual(["image/svg+xml", "image/png"]);
    expect(declared.apple.map((icon) => icon.url)).toEqual(["/icons/icon-192.png"]);
    for (const icon of [...declared.icon, ...declared.apple]) {
      expect(inPublic(icon.url), icon.url).toBe(true);
    }
  });

  it("os ícones do manifest também existem em public/", () => {
    const { icons } = manifest();
    expect(icons?.length).toBeGreaterThanOrEqual(3);
    for (const icon of icons ?? []) expect(inPublic(icon.src), icon.src).toBe(true);
  });
});
