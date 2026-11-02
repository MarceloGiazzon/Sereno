import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BusyButton } from "./BusyButton";

const render = (props: { busy: boolean; disabled?: boolean }) =>
  renderToStaticMarkup(
    createElement(
      BusyButton,
      { className: "btn", type: "button", busyLabel: "Enviando…", ...props },
      "Enviar",
    ),
  );

describe("BusyButton", () => {
  it("parado: o rótulo de sempre, sem aria-busy nem disabled", () => {
    const html = render({ busy: false });
    expect(html).toBe('<button class="btn" type="button">Enviar</button>');
  });

  it("ocupado: o rótulo de espera, aria-busy e desabilitado", () => {
    const html = render({ busy: true });
    expect(html).toContain("Enviando…");
    expect(html).not.toContain("Enviar<");
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('disabled=""');
  });

  it("o disabled da prop vale parado, sem aria-busy", () => {
    const html = render({ busy: false, disabled: true });
    expect(html).toContain('disabled=""');
    expect(html).not.toContain("aria-busy");
    expect(html).toContain("Enviar");
  });

  it("type e className passam", () => {
    const html = renderToStaticMarkup(
      createElement(
        BusyButton,
        { busy: false, busyLabel: "…", type: "submit", className: "btn btn--primary" },
        "Ok",
      ),
    );
    expect(html).toContain('type="submit"');
    expect(html).toContain('class="btn btn--primary"');
  });
});
