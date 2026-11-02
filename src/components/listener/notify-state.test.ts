import { describe, expect, it } from "vitest";
import {
  INSTALL_HINT_KEY,
  installHint,
  notifySupport,
  pushKey,
  urlBase64ToUint8Array,
  usedByOtherPlaylist,
  type NotifyEnvironment,
  type NotifySupport,
} from "./notify-state";

const full: NotifyEnvironment = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  os: "desktop",
  standalone: false,
};
const support = (over: Partial<NotifyEnvironment>) => notifySupport({ ...full, ...over });

describe("notifySupport", () => {
  it("navegador com service worker, PushManager e Notification: dá para assinar", () => {
    expect(support({})).toBe("supported");
    expect(support({ os: "android" })).toBe("supported");
  });

  it("falta qualquer uma das três peças: o botão nem aparece", () => {
    expect(support({ hasServiceWorker: false })).toBe("unsupported");
    expect(support({ hasPushManager: false })).toBe("unsupported");
    expect(support({ hasNotification: false })).toBe("unsupported");
  });

  it("iPhone fora do app instalado: só a dica, mesmo que o navegador diga ter push", () => {
    expect(support({ os: "ios", hasPushManager: false })).toBe("needs-install");
    expect(support({ os: "ios" })).toBe("needs-install");
  });

  it("iPhone com o app instalado na tela de início: assina normalmente", () => {
    expect(support({ os: "ios", standalone: true })).toBe("supported");
  });

  it("iPhone instalado mas sem push (iOS antigo): nada a mostrar", () => {
    expect(support({ os: "ios", standalone: true, hasPushManager: false })).toBe("unsupported");
  });

  it("o app instalado no Android ou no computador não muda nada", () => {
    expect(support({ os: "android", standalone: true })).toBe("supported");
    expect(support({ standalone: true, hasPushManager: false })).toBe("unsupported");
  });
});

describe("urlBase64ToUint8Array", () => {
  // Uma chave pública VAPID tem 65 bytes (ponto P-256 sem compressão, que começa em 0x04).
  const publicKey =
    "BEl62iUYgUivxIkv69yViEuiBIa-ZlQ9JQnsJ7C7mQ0ELn3F8mWOTPVsLbCnlf0p1ByPTN-eMEQQ9MQZjIDQbDU";

  it("decodifica base64url sem preenchimento", () => {
    const bytes = urlBase64ToUint8Array(publicKey);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04);
    expect(Buffer.from(bytes).toString("base64url")).toBe(publicKey);
  });

  it("serve para qualquer comprimento (0, 1, 2 e 3 sobras de preenchimento)", () => {
    for (let size = 0; size <= 12; size++) {
      const original = Uint8Array.from({ length: size }, (_, i) => (i * 37 + 250) % 256);
      const encoded = Buffer.from(original).toString("base64url");
      expect([...urlBase64ToUint8Array(encoded)], `${size} bytes`).toEqual([...original]);
    }
  });

  it("trata `-` e `_` como `+` e `/`", () => {
    // 0xfb 0xff 0xfe codifica como "+//+" em base64 e "-__-" em base64url.
    expect([...urlBase64ToUint8Array("-__-")]).toEqual([0xfb, 0xff, 0xfe]);
  });
});

describe("pushKey", () => {
  it("é uma chave por playlist", () => {
    expect(pushKey("a-1")).toBe("sereno-push-a-1");
    expect(pushKey("a-1")).not.toBe(pushKey("a-2"));
  });
});

describe("usedByOtherPlaylist", () => {
  const storeOf = (entries: Record<string, string>) => {
    const keys = Object.keys(entries);
    return {
      length: keys.length,
      key: (i: number) => keys[i] ?? null,
      getItem: (k: string) => entries[k] ?? null,
    };
  };
  const EP = "https://fcm.googleapis.com/fcm/send/aparelho";

  it("outra playlist com o mesmo endereço: sim", () => {
    const store = storeOf({ [pushKey("a")]: EP, [pushKey("b")]: EP });
    expect(usedByOtherPlaylist(store, EP, "a")).toBe(true);
    expect(usedByOtherPlaylist(store, EP, "b")).toBe(true);
  });

  it("só a própria playlist usa o endereço: não", () => {
    expect(usedByOtherPlaylist(storeOf({ [pushKey("a")]: EP }), EP, "a")).toBe(false);
  });

  it("outra playlist já desativada (marca vazia) ou com outro endereço: não", () => {
    const store = storeOf({
      [pushKey("a")]: EP,
      [pushKey("b")]: "",
      [pushKey("c")]: "https://fcm.googleapis.com/fcm/send/outro",
    });
    expect(usedByOtherPlaylist(store, EP, "a")).toBe(false);
  });

  it("chaves de outras coisas, mesmo com o mesmo valor, não contam", () => {
    const store = storeOf({ [pushKey("a")]: EP, "sereno-mine": EP, "sereno-theme": EP });
    expect(usedByOtherPlaylist(store, EP, "a")).toBe(false);
  });

  it("um slug que é prefixo de outro não se confunde com ele", () => {
    const store = storeOf({ [pushKey("abc")]: EP, [pushKey("abcd")]: EP });
    expect(usedByOtherPlaylist(store, EP, "abc")).toBe(true);
    expect(usedByOtherPlaylist(storeOf({ [pushKey("abc")]: EP }), EP, "abcd")).toBe(true);
  });
});

describe("installHint (T84)", () => {
  const hint = (support: NotifySupport, inApp: boolean, dismissed: boolean) =>
    installHint({ support, inApp, dismissed });

  it("iPhone fora do app instalado: o cartão, até dispensar; depois, a linha", () => {
    expect(hint("needs-install", false, false)).toBe("card");
    expect(hint("needs-install", false, true)).toBe("line");
  });

  it("no navegador de outro app o InAppNotice já orienta: nada", () => {
    expect(hint("needs-install", true, false)).toBe("none");
    expect(hint("needs-install", true, true)).toBe("none");
  });

  it("onde não há o que instalar, nada", () => {
    for (const support of ["supported", "unsupported"] as const) {
      expect(hint(support, false, false)).toBe("none");
      expect(hint(support, false, true)).toBe("none");
    }
  });

  it("o nome da chave guardada é um contrato (quem dispensou não vê o cartão de novo)", () => {
    expect(INSTALL_HINT_KEY).toBe("sereno-install-hint-dismissed");
  });
});
