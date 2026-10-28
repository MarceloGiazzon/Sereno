import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HeardMarker } from "./HeardMarker";
import { InAppNotice } from "./InAppNotice";

describe("HeardMarker no HTML do servidor", () => {
  it("fica vazio: o servidor não sabe o que esta pessoa ouviu", () => {
    const html = renderToStaticMarkup(
      createElement(HeardMarker, {
        slug: "advento-k7qx9m2p",
        position: 2,
        labels: { heard: "Ouvida", notHeard: "Não ouvida" },
      }),
    );
    expect(html).toBe('<span class="day__status"></span>');
  });
});

describe("InAppNotice no HTML do servidor", () => {
  it("não aparece: só a hidratação sabe em que navegador está", () => {
    expect(renderToStaticMarkup(createElement(InAppNotice, { text: "aviso" }))).toBe("");
  });
});
