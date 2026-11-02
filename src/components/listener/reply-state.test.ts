import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { replyFailure, replyLabels, replyUrl } from "./reply-state";

describe("reply-state", () => {
  it("cada falha tem a sua mensagem; o resto (e a rede, 0) é a genérica", () => {
    expect(replyFailure(429)).toBe("limit");
    expect(replyFailure(404)).toBe("closed");
    expect(replyFailure(410)).toBe("gone");
    for (const status of [0, 400, 403, 500, 502]) expect(replyFailure(status)).toBe("generic");
  });

  it("o endereço da resposta, com o slug codificado", () => {
    expect(replyUrl("doze-cancoes-k7qx9m2p", 3)).toBe(
      "/api/p/doze-cancoes-k7qx9m2p/tracks/3/reply",
    );
    expect(replyUrl("a/b", 1)).toBe("/api/p/a%2Fb/tracks/1/reply");
  });

  it("os textos saem do dicionário, na língua pedida", () => {
    expect(replyLabels(createT("pt-BR")).open).toBe("Responder ao bilhete");
    expect(replyLabels(createT("en")).open).toBe("Reply to the note");
    expect(replyLabels(createT("es")).errors.closed).toBe(
      "Las respuestas de esta playlist están cerradas.",
    );
  });
});
