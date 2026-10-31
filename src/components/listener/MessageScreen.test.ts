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
});
