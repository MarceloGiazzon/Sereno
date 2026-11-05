import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createT } from "@/i18n";
import { MessageScreen } from "./MessageScreen";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

const t = createT("pt-BR");

describe("MessageScreen", () => {
  it("título, dica e o caminho de volta", () => {
    const html = renderToStaticMarkup(
      createElement(MessageScreen, { t, title: "Esta playlist foi removida.", hint: "Confira." }),
    );
    expect(html).toContain('<h1 class="display">Esta playlist foi removida.</h1>');
    expect(html).toContain('<p class="muted">Confira.</p>');
    expect(html).toContain('<a class="btn" href="/">Ir para o início</a>');
  });

  it("sem dica, não há parágrafo", () => {
    const html = renderToStaticMarkup(createElement(MessageScreen, { t, title: "x" }));
    expect(html).not.toContain('<p class="muted">');
  });

  it("os botões a mais vêm antes de “Ir para o início”, na ordem recebida", () => {
    const html = renderToStaticMarkup(
      createElement(MessageScreen, {
        t,
        title: "x",
        actions: [
          { label: "Entrar", href: "/entrar?next=%2Fp%2Fa" },
          { label: "Pré-visualizar", href: "/e/id/previa" },
        ],
      }),
    );
    const entrar = html.indexOf('href="/entrar?next=%2Fp%2Fa"');
    const preview = html.indexOf('href="/e/id/previa"');
    const home = html.indexOf('<a class="btn" href="/">');
    expect(entrar).toBeGreaterThan(-1);
    expect(entrar).toBeLessThan(preview);
    expect(preview).toBeLessThan(home);
    expect(html).toContain('<a class="btn btn--primary" href="/entrar?next=%2Fp%2Fa">Entrar</a>');
  });

  it("o rótulo é texto, nunca marcação", () => {
    const html = renderToStaticMarkup(
      createElement(MessageScreen, {
        t,
        title: "x",
        actions: [{ label: "<img src=x onerror=alert(1)>", href: "/a" }],
      }),
    );
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
