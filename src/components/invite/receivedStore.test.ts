import { describe, expect, it } from "vitest";
import {
  MAX_RECEIVED,
  parseReceived,
  tokensOf,
  upsertReceived,
  type ReceivedEntry,
} from "./receivedStore";

const A = "k7Qx9mPz2LwRa1B2c3D4e5F6";
const B = "AbCdEfGhIjKlMnOpQrStUvWx";
const entry = (over: Partial<ReceivedEntry> = {}): ReceivedEntry => ({
  slug: "dezembro-k7qx9m2p",
  title: "Dezembro",
  claimToken: A,
  claimedAt: "2026-12-01T12:00:00.000Z",
  ...over,
});
const raw = (items: unknown) => JSON.stringify(items);

describe("parseReceived", () => {
  it("lê o que o aparelho guardou", () => {
    expect(parseReceived(raw([entry()]))).toEqual([entry()]);
  });

  it("nunca lança: nada, vazio, JSON quebrado ou que não é lista dão lista vazia", () => {
    for (const value of [null, "", "{", "null", "42", '"x"', "{}", '{"slug":"a"}']) {
      expect(parseReceived(value), String(value)).toEqual([]);
    }
  });

  it("descarta o item sem slug ou token no formato, e o que não é objeto", () => {
    const items = [
      entry(),
      entry({ slug: "../etc/passwd" }),
      entry({ slug: "Maiusculas" }),
      entry({ slug: "" }),
      entry({ slug: "a".repeat(81) }),
      entry({ claimToken: "curto" }),
      entry({ claimToken: `${A}x` }),
      entry({ claimToken: "%".repeat(24) }),
      null,
      42,
      "x",
      [],
    ];
    expect(parseReceived(raw(items))).toEqual([entry()]);
  });

  it("o título é cortado em 80 e aparado, e o que não é texto vira vazio", () => {
    expect(parseReceived(raw([entry({ title: `  ${"x".repeat(120)}  ` })]))[0]!.title).toBe(
      "x".repeat(80),
    );
    expect(parseReceived(raw([{ ...entry(), title: 5 }]))[0]!.title).toBe("");
  });

  it("uma data que não é data vira o início dos tempos (e a entrada vai para o fim)", () => {
    const list = parseReceived(
      raw([
        entry({ slug: "velha-aaaa1111", claimedAt: "ontem" }),
        entry({ slug: "nova-bbbb2222", claimedAt: "2026-12-02T00:00:00.000Z" }),
      ]),
    );
    expect(list.map((e) => e.slug)).toEqual(["nova-bbbb2222", "velha-aaaa1111"]);
    expect(list[1]!.claimedAt).toBe("1970-01-01T00:00:00.000Z");
  });

  it("a mais recente primeiro; o mesmo slug uma vez só (vale a primeira vista)", () => {
    const list = parseReceived(
      raw([
        entry({ slug: "a-aaaa1111", claimedAt: "2026-12-01T00:00:00.000Z" }),
        entry({ slug: "b-bbbb2222", claimedAt: "2026-12-03T00:00:00.000Z" }),
        entry({ slug: "a-aaaa1111", claimToken: B, claimedAt: "2026-12-05T00:00:00.000Z" }),
      ]),
    );
    expect(list.map((e) => e.slug)).toEqual(["b-bbbb2222", "a-aaaa1111"]);
    expect(list[1]!.claimToken).toBe(A);
  });

  it("no máximo 100, mesmo que o armazenamento tenha mais", () => {
    const many = Array.from({ length: 150 }, (_, i) => entry({ slug: `lista-${i}-aaaa1111` }));
    expect(parseReceived(raw(many))).toHaveLength(MAX_RECEIVED);
    expect(MAX_RECEIVED).toBe(100);
  });
});

describe("upsertReceived", () => {
  it("põe a nova no começo", () => {
    const first = entry({ slug: "a-aaaa1111" });
    const next = entry({ slug: "b-bbbb2222", claimToken: B });
    expect(upsertReceived(raw([first]), next).map((e) => e.slug)).toEqual([
      "b-bbbb2222",
      "a-aaaa1111",
    ]);
  });

  it("um convite novo da mesma playlist substitui o antigo", () => {
    const old = entry({ claimToken: A, title: "Antigo" });
    const next = entry({ claimToken: B, title: "Novo" });
    const list = upsertReceived(raw([old]), next);
    expect(list).toEqual([next]);
  });

  it("uma entrada inválida não muda nada", () => {
    const current = [entry()];
    expect(upsertReceived(raw(current), entry({ claimToken: "curto" }))).toEqual(current);
    expect(upsertReceived(null, entry({ slug: "NÃO" }))).toEqual([]);
  });

  it("sem nada guardado, só a nova; guarda no máximo 100", () => {
    expect(upsertReceived(null, entry())).toEqual([entry()]);
    const many = Array.from({ length: 100 }, (_, i) =>
      entry({ slug: `lista-${i}-aaaa1111`, claimedAt: "2026-12-01T00:00:00.000Z" }),
    );
    const list = upsertReceived(raw(many), entry({ slug: "nova-cccc3333" }));
    expect(list).toHaveLength(100);
    expect(list[0]!.slug).toBe("nova-cccc3333");
  });
});

describe("tokensOf", () => {
  it("só os tokens, na ordem da lista", () => {
    expect(
      tokensOf([entry({ claimToken: A }), entry({ slug: "b-bbbb2222", claimToken: B })]),
    ).toEqual([A, B]);
    expect(tokensOf([])).toEqual([]);
  });
});
