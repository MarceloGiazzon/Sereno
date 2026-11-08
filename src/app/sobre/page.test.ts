import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let acceptLanguage: string | null = null;
vi.mock("next/headers", () => ({
  headers: async () => new Headers(acceptLanguage ? { "accept-language": acceptLanguage } : {}),
}));
vi.mock("@/app/_lib/session", () => ({
  currentAccount: async () => ({ account: null, authEnabled: false }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {} }) }));

import About, { generateMetadata } from "./page";
import { messages as en } from "@/i18n/en";
import { messages as es } from "@/i18n/es";
import { messages as ptBR } from "@/i18n/pt-BR";

beforeEach(() => {
  acceptLanguage = null;
});

const render = async () => renderToStaticMarkup(createElement("div", null, await About()));

describe("/sobre", () => {
  it.each([
    ["pt-BR,pt;q=0.9", "pt-BR", ptBR],
    ["es-MX,es;q=0.9,en;q=0.5", "es", es],
    ["en-US,en;q=0.9", "en", en],
  ])("com Accept-Language %s mostra o texto em %s", async (header, _locale, dictionary) => {
    acceptLanguage = header;
    const html = await render();
    expect(html).toContain(dictionary["about.title"]);
    expect(html).toContain(dictionary["about.principles.nospoiler.title"]);
    expect((await generateMetadata()).title).toBe(
      `${dictionary["about.pageTitle"]} · ${dictionary["app.name"]}`,
    );
  });

  it("aponta para criar uma playlist", async () => {
    expect(await render()).toContain('href="/nova"');
  });

  it("o bilhete de exemplo: o último quadro é a frase inteira e os dois primeiros têm as mesmas palavras, fora de ordem", async () => {
    for (const dictionary of [ptBR, es, en]) {
      const words = (key: "about.demo.s1" | "about.demo.s2" | "about.demo.s3") =>
        dictionary[key].split(" ");
      const final = words("about.demo.s3");
      for (const key of ["about.demo.s1", "about.demo.s2"] as const) {
        expect([...words(key)].sort()).toEqual([...final].sort());
        expect(words(key)).not.toEqual(final);
      }
    }
  });

  it("só os quadros embaralhados ficam escondidos de leitores de tela", async () => {
    const html = await render();
    expect(html.match(/class="scramble" aria-hidden="true"/g)).toHaveLength(2);
    expect(html).toContain('class="scramble is-complete"');
  });
});
