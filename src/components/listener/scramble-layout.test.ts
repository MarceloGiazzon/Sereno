import { describe, expect, it } from "vitest";
import { chunkTokens } from "./scramble-layout";

describe("chunkTokens", () => {
  const tokens = ["a", "b", "c", "d", "e"];

  it("sem grupos, cada ficha fica solta", () => {
    expect(chunkTokens(tokens, null)).toEqual([["a"], ["b"], ["c"], ["d"], ["e"]]);
  });

  it("com grupos, as fichas se dividem na ordem", () => {
    expect(chunkTokens(tokens, [2, 3])).toEqual([
      ["a", "b"],
      ["c", "d", "e"],
    ]);
    expect(chunkTokens(tokens, [5])).toEqual([tokens]);
  });

  it("grupos que não fecham com as fichas são ignorados", () => {
    const loose = tokens.map((t) => [t]);
    expect(chunkTokens(tokens, [2, 2])).toEqual(loose); // falta uma
    expect(chunkTokens(tokens, [3, 3])).toEqual(loose); // sobra uma
    expect(chunkTokens(tokens, [])).toEqual(loose);
    expect(chunkTokens(tokens, [0, 5])).toEqual(loose);
    expect(chunkTokens(tokens, [-1, 6])).toEqual(loose);
    expect(chunkTokens(tokens, [2.5, 2.5])).toEqual(loose);
  });

  it("nenhuma ficha se perde nem se repete", () => {
    expect(chunkTokens(tokens, [1, 1, 1, 2]).flat()).toEqual(tokens);
  });
});
