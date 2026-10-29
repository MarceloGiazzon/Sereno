import { describe, expect, it } from "vitest";
import { errorMessage, shouldRefresh } from "./errors";
import { makeT } from "./messages";

const t = makeT({
  "editor.error": "Não foi possível salvar",
  "editor.errorLimit": "Muitas tentativas",
});
const fail = (status: number, code: string, message = "do servidor") => ({ status, code, message });

describe("errorMessage", () => {
  it("o motivo que o servidor deu vale para recusas do pedido", () => {
    expect(errorMessage(fail(409, "LOCKED", "Esta faixa já foi liberada."), t)).toBe(
      "Esta faixa já foi liberada.",
    );
    expect(errorMessage(fail(422, "LINK_UNSUPPORTED", "Link não reconhecido."), t)).toBe(
      "Link não reconhecido.",
    );
    expect(errorMessage(fail(400, "VALIDATION", "Título longo demais."), t)).toBe(
      "Título longo demais.",
    );
    expect(errorMessage(fail(410, "GONE", "Esta playlist foi removida."), t)).toBe(
      "Esta playlist foi removida.",
    );
  });

  it("link que o servidor não alcançou (502) explica o motivo, porque a pessoa pode agir", () => {
    expect(
      errorMessage(
        fail(502, "LINK_UNREACHABLE", "O Spotify não respondeu. Tente de novo em instantes."),
        t,
      ),
    ).toBe("O Spotify não respondeu. Tente de novo em instantes.");
  });

  it("um 502 que não é do link (proxy, app fora do ar) segue sendo o texto genérico", () => {
    expect(errorMessage(fail(502, "INTERNAL", "Bad Gateway"), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(502, "OUTRO", "qualquer"), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(502, "LINK_UNREACHABLE", ""), t)).toBe("Não foi possível salvar");
  });

  it("limite de pedidos tem texto próprio", () => {
    expect(
      errorMessage(fail(429, "RATE_LIMITED", "Muitas tentativas. Tente de novo daqui a pouco."), t),
    ).toBe("Muitas tentativas");
    expect(errorMessage(fail(429, "X"), t)).toBe("Muitas tentativas");
  });

  it("rede, 5xx, resposta que não é do app e mensagem vazia: o texto genérico", () => {
    expect(errorMessage(fail(0, "NETWORK", ""), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(500, "INTERNAL", "Erro interno."), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(503, "X", "qualquer"), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(500, "OUTRO", "qualquer"), t)).toBe("Não foi possível salvar");
    expect(errorMessage(fail(499, "OUTRO", "qualquer"), t)).toBe("qualquer");
    expect(errorMessage(fail(404, "INTERNAL", "texto de proxy"), t)).toBe(
      "Não foi possível salvar",
    );
    expect(errorMessage(fail(409, "LOCKED", ""), t)).toBe("Não foi possível salvar");
  });
});

describe("shouldRefresh", () => {
  it("LOCKED, GONE e NOT_FOUND deixam a tela desatualizada; o resto não", () => {
    expect(shouldRefresh(fail(409, "LOCKED"))).toBe(true);
    expect(shouldRefresh(fail(410, "GONE"))).toBe(true);
    expect(shouldRefresh(fail(404, "NOT_FOUND"))).toBe(true);
    for (const code of [
      "VALIDATION",
      "LIMIT",
      "LINK_UNSUPPORTED",
      "RATE_LIMITED",
      "NETWORK",
      "INTERNAL",
    ]) {
      expect(shouldRefresh(fail(400, code)), code).toBe(false);
    }
  });
});
