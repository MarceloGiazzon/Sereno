import { describe, expect, it } from "vitest";
import { openTargets, type ClientOS, type OpenTarget, type TrackLinks } from "@/core/links";
import { createT } from "@/i18n";
import {
  arrangeButtons,
  BRAVE_TIP_KEY,
  buildOpenLabels,
  heardKey,
  heardStatus,
  OPEN_PREF_KEY,
  openedWrites,
  OPEN_LABEL_KEYS,
  parseHeard,
  withHeard,
} from "./open-state";

const t = createT("pt-BR");

const button = (kind: OpenTarget["kind"], primary: boolean): OpenTarget => ({
  kind,
  href: `https://exemplo.test/${kind}`,
  labelKey: "open.browser",
  primary,
});
const app = button("youtube-app", true);
const browser = button("youtube-browser", true);
const brave = button("brave", false);
const spotify = button("spotify-app", false);
const kinds = (list: OpenTarget[]) => list.map((b) => b.kind);

describe("arrangeButtons", () => {
  const all = [app, browser, brave, spotify];

  it("sem preferência, o primeiro `primary` fica à vista e o resto vai para “Outras opções”, na ordem dada", () => {
    const { main, more } = arrangeButtons(all, null);
    expect(main.kind).toBe("youtube-app");
    expect(kinds(more)).toEqual(["youtube-browser", "brave", "spotify-app"]);
  });

  it("a preferência vale como principal; os outros seguem na ordem dada", () => {
    const { main, more } = arrangeButtons(all, "youtube-browser");
    expect(main.kind).toBe("youtube-browser");
    expect(kinds(more)).toEqual(["youtube-app", "brave", "spotify-app"]);
  });

  it("a preferência que estava em “Outras opções” passa a ser a principal", () => {
    const { main, more } = arrangeButtons(all, "brave");
    expect(main.kind).toBe("brave");
    expect(kinds(more)).toEqual(["youtube-app", "youtube-browser", "spotify-app"]);
  });

  it("nenhum botão aparece duas vezes, nem some", () => {
    for (const pref of [null, ...all.map((b) => b.kind)]) {
      const { main, more } = arrangeButtons(all, pref);
      expect([main.kind, ...kinds(more)].sort()).toEqual(kinds(all).sort());
    }
  });

  it("preferência que não existe na lista (outro aparelho, valor estranho) é ignorada", () => {
    expect(arrangeButtons(all, "spotify")).toEqual(arrangeButtons(all, null));
    expect(arrangeButtons(all, "")).toEqual(arrangeButtons(all, null));
    expect(arrangeButtons([browser], "brave").main).toEqual(browser);
  });

  it("não altera a lista recebida", () => {
    const copy = [...all];
    arrangeButtons(all, "brave");
    expect(all).toEqual(copy);
  });

  it("sem nenhum `primary`, o primeiro da lista", () => {
    expect(arrangeButtons([brave, spotify], null).main.kind).toBe("brave");
  });

  it("só com Spotify, ele é o principal e não sobra nada", () => {
    const only = openTargets({ spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" } }, "desktop", {
      inBrave: false,
    });
    const { main, more } = arrangeButtons(only.buttons, null);
    expect(main.kind).toBe("spotify-app");
    expect(more).toEqual([]);
  });

  it("em cada aparelho, o principal é o de antes (as decisões do spike não mudaram)", () => {
    const links = {
      youtube: { id: "dQw4w9WgXcQ", start: 0, music: false },
      spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" },
    };
    for (const os of ["android", "ios", "desktop"] as const) {
      const { buttons } = openTargets(links, os, { inBrave: false });
      expect(arrangeButtons(buttons, null).main).toEqual(buttons.find((b) => b.primary));
    }
  });
});

describe("parseHeard e withHeard", () => {
  it("lê a lista de posições", () => {
    expect(parseHeard("[1,3,12]")).toEqual([1, 3, 12]);
  });

  it("valor ausente, quebrado ou de outro formato vira lista vazia", () => {
    for (const raw of [null, "", "[1,", "{}", '"1"', "3", "null", "true"]) {
      expect(parseHeard(raw)).toEqual([]);
    }
  });

  it("descarta o que não é posição (texto, fração, zero, negativo)", () => {
    expect(parseHeard('[1,"2",2.5,0,-3,null,4]')).toEqual([1, 4]);
  });

  it("marca uma posição, sem repetir e em ordem", () => {
    expect(withHeard(null, 3)).toBe("[3]");
    expect(withHeard("[5,1]", 3)).toBe("[1,3,5]");
    expect(withHeard("[1,3]", 3)).toBe("[1,3]");
    expect(withHeard("[2]", 10)).toBe("[2,10]");
  });

  it("recomeça de uma lista boa se o valor guardado estava estragado", () => {
    expect(withHeard("lixo", 2)).toBe("[2]");
  });

  it("a chave é por playlist", () => {
    expect(heardKey("advento-k7qx9m2p")).toBe("sereno-heard-advento-k7qx9m2p");
    expect(heardKey("a")).not.toBe(heardKey("b"));
  });
});

describe("heardStatus", () => {
  it("sem leitura (servidor) não afirma nada, nem “não ouvida”", () => {
    expect(heardStatus(null, 1)).toBe("unknown");
  });

  it("lido e com a posição: ouvida; lido e sem ela (ou vazio ou estragado): não ouvida", () => {
    expect(heardStatus("[1,3]", 3)).toBe("heard");
    expect(heardStatus("[1,3]", 2)).toBe("not-heard");
    expect(heardStatus("", 1)).toBe("not-heard");
    expect(heardStatus("lixo{", 1)).toBe("not-heard");
  });
});

describe("openedWrites", () => {
  const base = {
    kind: "youtube-browser",
    slug: "advento-k7qx9m2p",
    position: 3,
    heardRaw: null,
    inBrave: false,
  };

  it("grava a escolha e marca a faixa como ouvida, na chave da playlist", () => {
    expect(openedWrites(base)).toEqual([
      ["sereno-open-pref", "youtube-browser"],
      ["sereno-heard-advento-k7qx9m2p", "[3]"],
    ]);
  });

  it("acrescenta à lista de ouvidas que o aparelho já tinha", () => {
    expect(openedWrites({ ...base, heardRaw: "[1,2]" })[1]).toEqual([
      "sereno-heard-advento-k7qx9m2p",
      "[1,2,3]",
    ]);
  });

  it("no Brave também marca a dica como vista; fora dele, não", () => {
    expect(openedWrites({ ...base, inBrave: true }).at(-1)).toEqual(["sereno-brave-tip-seen", "1"]);
    expect(openedWrites(base).some(([key]) => key === "sereno-brave-tip-seen")).toBe(false);
  });
});

describe("chaves do armazenamento (contrato de 06, não mudam sem migrar o que já está nos aparelhos)", () => {
  it("têm os nomes de 06", () => {
    expect(OPEN_PREF_KEY).toBe("sereno-open-pref");
    expect(BRAVE_TIP_KEY).toBe("sereno-brave-tip-seen");
  });
});

describe("buildOpenLabels", () => {
  it("traz um texto para cada rótulo que `openTargets` pode pedir", () => {
    const labels = buildOpenLabels(t);
    const links: TrackLinks[] = [
      { youtube: { id: "dQw4w9WgXcQ", start: 0, music: false } },
      { youtube: { id: "dQw4w9WgXcQ", start: 0, music: true } },
      { spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" } },
      {
        youtube: { id: "dQw4w9WgXcQ", start: 0, music: false },
        spotify: { id: "4uLU6hMCjMI75M1A2tKUQC" },
      },
    ];
    for (const os of ["desktop", "android", "ios"] as ClientOS[]) {
      for (const inBrave of [false, true]) {
        for (const link of links) {
          for (const target of openTargets(link, os, { inBrave }).buttons) {
            expect(labels.buttons[target.labelKey], target.labelKey).toBeTruthy();
          }
        }
      }
    }
  });

  it("cada texto fixo é o certo (copiar, copiado e falha não se confundem)", () => {
    const labels = buildOpenLabels(t);
    expect(labels.copy).toBe("Copiar link");
    expect(labels.copied).toBe("Copiado");
    expect(labels.copyFailed).toBe("Não foi possível copiar");
    expect(labels.more).toBe("Outras opções");
    expect(labels.playing).toBe("Tocando lá fora. Volte aqui para ler a letra.");
    expect(labels.braveTip).toContain("Reprodução em segundo plano");
    expect(labels.lockScreenHint).toContain("tela bloqueada");
    expect(labels.buttons["open.youtubeApp"]).toBe("Abrir no app do YouTube");
    expect(labels.buttons["open.ytMusicApp"]).toBe("Abrir no YouTube Music");
    expect(labels.buttons["open.browser"]).toBe("Abrir no navegador");
    expect(labels.buttons["open.spotifyApp"]).toBe("Abrir no Spotify");
    expect(labels.buttons["open.brave"]).toBe("Abrir no Brave");
  });

  it("cada chave da lista está no dicionário e os textos fixos não vêm vazios", () => {
    const labels = buildOpenLabels(t);
    expect(Object.keys(labels.buttons).sort()).toEqual([...OPEN_LABEL_KEYS].sort());
    for (const text of Object.values(labels.buttons)) expect(text).not.toMatch(/^open\./);
    for (const key of [
      "more",
      "copy",
      "copied",
      "copyFailed",
      "playing",
      "braveTip",
      "lockScreenHint",
    ] as const) {
      expect(labels[key], key).toMatch(/\S/);
    }
  });
});
