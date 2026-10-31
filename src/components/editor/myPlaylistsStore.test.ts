import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cryptoRandom, randomString } from "@/core/random";
import { makeSlug } from "@/core/slug";
import {
  EDIT_TOKEN_SHAPE,
  MAX_MINE,
  MINE_KEY,
  editPath,
  parseMine,
  removeMine,
  forgetPlaylist,
  rememberPlaylist,
  upsertMine,
  type MineEntry,
} from "./myPlaylistsStore";

const TOKEN = "k7Qx9mPz2LwRa1B2c3D4e5F6";
const OTHER = "AbCdEfGhIjKlMnOpQrStUvWx";

const entry = (over: Partial<MineEntry> = {}): MineEntry => ({
  title: "Dezembro",
  slug: "dezembro-k7qx9m2p",
  editUrl: editPath(TOKEN),
  published: true,
  updatedAt: "2026-10-28T12:00:00.000Z",
  ...over,
});

describe("formatos", () => {
  it("o token que o servidor gera e o slug que ele monta passam nos formatos do cliente", () => {
    // `newToken()` é isto mesmo (server/security/tokens.ts); o cliente não pode importar o servidor.
    for (let i = 0; i < 200; i++) {
      const token = randomString(24, cryptoRandom);
      expect(EDIT_TOKEN_SHAPE.test(token)).toBe(true);
      const slug = makeSlug("Doze canções para atravessar dezembro", cryptoRandom);
      expect(parseMine(JSON.stringify([entry({ editUrl: editPath(token), slug })]))[0]!.slug).toBe(
        slug,
      );
    }
  });

  it("o caminho de edição é /e/<token>", () => {
    expect(editPath(TOKEN)).toBe(`/e/${TOKEN}`);
  });
});

describe("parseMine", () => {
  it("lê uma entrada completa como ela foi gravada", () => {
    expect(parseMine(JSON.stringify([entry()]))).toEqual([entry()]);
  });

  it("sem valor, com JSON quebrado ou com outra coisa que não uma lista: lista vazia", () => {
    for (const raw of [null, "", "{ quebrado", "null", "42", '"texto"', "{}", '{"0":1}']) {
      expect(parseMine(raw), String(raw)).toEqual([]);
    }
  });

  it("ignora o que não é uma entrada, mas guarda as boas ao lado", () => {
    const raw = JSON.stringify([null, 7, "x", [], {}, { editUrl: 5 }, entry()]);
    expect(parseMine(raw)).toEqual([entry()]);
  });

  it("não deixa nenhum endereço fora de /e/<token> chegar a um href", () => {
    const bad = [
      "javascript:alert(1)",
      "data:text/html,<script>1</script>",
      `//evil.example/e/${TOKEN}`,
      `/\\evil.example/e/${TOKEN}`,
      `/e/${TOKEN}/previa`,
      `/e/${TOKEN}/`,
      `/e/${TOKEN}?x=1`,
      `/e/${TOKEN}#x`,
      `/e/../e/${TOKEN}`,
      "/e/curto",
      `/e/${TOKEN}x`,
      `/p/${TOKEN}`,
      "/",
      "",
    ];
    for (const editUrl of bad) {
      expect(parseMine(JSON.stringify([entry({ editUrl })])), editUrl).toEqual([]);
    }
  });

  it("um endereço completo vira só o caminho (o domínio de quem gravou não é seguido)", () => {
    const [e] = parseMine(JSON.stringify([entry({ editUrl: `https://outro.example/e/${TOKEN}` })]));
    expect(e!.editUrl).toBe(`/e/${TOKEN}`);
  });

  it("slug fora do formato some, e sem slug a playlist não conta como publicada", () => {
    for (const slug of ["", "Com Espaço", "../x", "a".repeat(81), "-começa-com-hífen", 5]) {
      const [e] = parseMine(JSON.stringify([{ ...entry(), slug }]));
      expect(e!.slug, String(slug)).toBe("");
      expect(e!.published, String(slug)).toBe(false);
    }
  });

  it("`published` só vale com o valor `true` mesmo", () => {
    for (const published of ["true", 1, null, undefined, "sim"]) {
      const [e] = parseMine(JSON.stringify([{ ...entry(), published }]));
      expect(e!.published, String(published)).toBe(false);
    }
  });

  it("título: apara, corta em 80 e vira vazio se não for texto", () => {
    expect(parseMine(JSON.stringify([entry({ title: "  Olá  " })]))[0]!.title).toBe("Olá");
    expect(parseMine(JSON.stringify([entry({ title: "x".repeat(500) })]))[0]!.title).toHaveLength(
      80,
    );
    expect(parseMine(JSON.stringify([{ ...entry(), title: { a: 1 } }]))[0]!.title).toBe("");
  });

  it("data inválida ou ausente vira a época, em vez de derrubar a entrada", () => {
    for (const updatedAt of ["ontem", "", 5, null]) {
      const [e] = parseMine(JSON.stringify([{ ...entry(), updatedAt }]));
      expect(e!.updatedAt, String(updatedAt)).toBe("1970-01-01T00:00:00.000Z");
    }
  });

  it("repete o mesmo link de edição só uma vez (fica o primeiro da lista)", () => {
    const raw = JSON.stringify([entry({ title: "A" }), entry({ title: "B" })]);
    expect(parseMine(raw).map((e) => e.title)).toEqual(["A"]);
  });

  it("a mais recente primeiro; datas iguais ficam na ordem gravada", () => {
    const raw = JSON.stringify([
      entry({ title: "velha", editUrl: editPath(TOKEN), updatedAt: "2026-01-01T00:00:00Z" }),
      entry({ title: "nova", editUrl: editPath(OTHER), updatedAt: "2026-06-01T00:00:00Z" }),
    ]);
    expect(parseMine(raw).map((e) => e.title)).toEqual(["nova", "velha"]);

    const same = JSON.stringify([
      entry({ title: "1", editUrl: editPath(TOKEN) }),
      entry({ title: "2", editUrl: editPath(OTHER) }),
    ]);
    expect(parseMine(same).map((e) => e.title)).toEqual(["1", "2"]);
  });

  it("não desenha mais que o teto, mesmo com milhares de entradas", () => {
    const many = Array.from({ length: 5000 }, (_, i) =>
      entry({ editUrl: editPath(String(i).padStart(24, "0")), title: `p${i}` }),
    );
    const parsed = parseMine(JSON.stringify(many));
    expect(parsed).toHaveLength(MAX_MINE);
    expect(parsed[0]!.title).toBe("p0"); // as primeiras são as mais recentes de quem grava
  });
});

describe("upsertMine", () => {
  it("entrada nova vai para o início", () => {
    const list = upsertMine(
      JSON.stringify([entry()]),
      entry({ editUrl: editPath(OTHER), title: "B" }),
    );
    expect(list.map((e) => e.title)).toEqual(["B", "Dezembro"]);
  });

  it("mesmo link de edição: substitui, sem duplicar", () => {
    const raw = JSON.stringify([entry({ title: "velho", published: false, slug: "" })]);
    const list = upsertMine(raw, entry({ title: "novo" }));
    expect(list).toEqual([entry({ title: "novo" })]);
  });

  it("começa do zero com o armazenamento vazio ou estragado", () => {
    expect(upsertMine(null, entry())).toEqual([entry()]);
    expect(upsertMine("lixo", entry())).toEqual([entry()]);
  });

  it("uma entrada inválida não apaga nem altera a lista", () => {
    const raw = JSON.stringify([entry()]);
    expect(upsertMine(raw, entry({ editUrl: "javascript:alert(1)" }))).toEqual([entry()]);
  });

  it("respeita o teto, descartando a mais antiga", () => {
    const full = Array.from({ length: MAX_MINE }, (_, i) =>
      entry({ editUrl: editPath(String(i).padStart(24, "0")), updatedAt: "2026-01-01T00:00:00Z" }),
    );
    const list = upsertMine(JSON.stringify(full), entry({ title: "recém-chegada" }));
    expect(list).toHaveLength(MAX_MINE);
    expect(list[0]!.title).toBe("recém-chegada");
  });
});

describe("rememberPlaylist", () => {
  let store: Map<string, string>;
  let events: string[];

  beforeEach(() => {
    store = new Map();
    events = [];
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal("window", { dispatchEvent: (e: Event) => events.push(e.type) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("grava em sereno-mine e avisa os componentes desta aba", () => {
    rememberPlaylist(entry());
    expect(MINE_KEY).toBe("sereno-mine");
    expect(JSON.parse(store.get("sereno-mine")!)).toEqual([entry()]);
    expect(events).toEqual(["sereno-storage"]);
  });

  it("atualiza a entrada que já existe em vez de repetir", () => {
    rememberPlaylist(entry({ title: "um", published: false }));
    rememberPlaylist(entry({ title: "dois" }));
    expect(parseMine(store.get("sereno-mine") ?? null).map((e) => e.title)).toEqual(["dois"]);
  });

  it("com o armazenamento bloqueado, não lança e não avisa ninguém", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    });
    expect(() => rememberPlaylist(entry())).not.toThrow();
    expect(events).toEqual([]);
  });
});

describe("removeMine e forgetPlaylist", () => {
  const two = JSON.stringify([
    entry(),
    entry({ editUrl: editPath(OTHER), title: "Outra", slug: "outra-aaaa1111" }),
  ]);

  it("tira só a playlist apagada", () => {
    const left = removeMine(two, editPath(TOKEN));
    expect(left.map((e) => e.editUrl)).toEqual([editPath(OTHER)]);
  });

  it("aceita o endereço completo, como o editor o tem (a lista guarda só o caminho)", () => {
    const left = removeMine(two, `https://sereno.exemplo${editPath(TOKEN)}`);
    expect(left.map((e) => e.editUrl)).toEqual([editPath(OTHER)]);
  });

  it("um endereço que não é de edição não apaga ninguém", () => {
    expect(removeMine(two, "")).toHaveLength(2);
    expect(removeMine(two, "https://sereno.exemplo/p/qualquer")).toHaveLength(2);
  });

  it("um endereço que não está na lista não muda nada; sem lista, fica vazia", () => {
    expect(removeMine(two, editPath("ZzZzZzZzZzZzZzZzZzZzZzZz"))).toHaveLength(2);
    expect(removeMine(null, editPath(TOKEN))).toEqual([]);
  });

  describe("com o armazenamento", () => {
    const store = new Map<string, string>();
    const events: string[] = [];
    beforeEach(() => {
      store.clear();
      events.length = 0;
      store.set(MINE_KEY, two);
      vi.stubGlobal("localStorage", {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      });
      vi.stubGlobal("window", { dispatchEvent: (e: Event) => events.push(e.type) });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("grava a lista sem a playlist apagada e avisa os componentes desta aba", () => {
      forgetPlaylist(editPath(TOKEN));
      expect(parseMine(store.get(MINE_KEY) ?? null).map((e) => e.editUrl)).toEqual([
        editPath(OTHER),
      ]);
      expect(events).toEqual(["sereno-storage"]);
    });
  });
});
