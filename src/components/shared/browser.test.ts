import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  copyText,
  readSession,
  readStored,
  removeSession,
  subscribeStored,
  writeSession,
  writeStored,
} from "./browser";

/** Um `window` mínimo: só o que `browser.ts` usa, com eventos de verdade (`EventTarget`). */
function fakeWindow(secure = true) {
  return Object.assign(new EventTarget(), { isSecureContext: secure });
}

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const blockedStorage = {
  getItem: () => {
    throw new DOMException("bloqueado", "SecurityError");
  },
  setItem: () => {
    throw new DOMException("cheio", "QuotaExceededError");
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("armazenamento", () => {
  beforeEach(() => {
    vi.stubGlobal("window", fakeWindow());
  });

  it("lê o que foi gravado e dá null para o que não existe", () => {
    vi.stubGlobal("localStorage", fakeStorage({ a: "1" }));
    expect(readStored("a")).toBe("1");
    expect(readStored("b")).toBeNull();
  });

  it("com o armazenamento bloqueado, ler dá null e gravar não lança nem avisa ninguém", () => {
    vi.stubGlobal("localStorage", blockedStorage);
    const onChange = vi.fn();
    const stop = subscribeStored(onChange);
    expect(readStored("a")).toBeNull();
    expect(() => writeStored("a", "1")).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
    stop();
  });

  it("gravar guarda o valor e avisa quem assinou nesta aba", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const onChange = vi.fn();
    const stop = subscribeStored(onChange);
    writeStored("a", "1");
    expect(readStored("a")).toBe("1");
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("também avisa quando outra aba grava (evento storage)", () => {
    const onChange = vi.fn();
    const stop = subscribeStored(onChange);
    window.dispatchEvent(new Event("storage"));
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
  });

  it("depois de cancelar a assinatura ninguém é avisado", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const onChange = vi.fn();
    subscribeStored(onChange)();
    writeStored("a", "1");
    window.dispatchEvent(new Event("storage"));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("copyText", () => {
  function fakeDocument(execCommand: () => boolean) {
    const field = {
      value: "",
      style: {} as Record<string, string>,
      setAttribute: vi.fn(),
      select: vi.fn(),
      setSelectionRange: vi.fn(),
      remove: vi.fn(),
    };
    const append = vi.fn();
    const previousFocus = { focus: vi.fn() };
    vi.stubGlobal("document", {
      createElement: () => field,
      body: { appendChild: append },
      activeElement: previousFocus,
      execCommand,
    });
    return { field, append, previousFocus };
  }

  it("usa a área de transferência quando a página é segura", async () => {
    vi.stubGlobal("window", fakeWindow(true));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copyText("https://youtu.be/x")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://youtu.be/x");
  });

  it("se a permissão for negada, tenta selecionar e copiar", async () => {
    vi.stubGlobal("window", fakeWindow(true));
    vi.stubGlobal("navigator", {
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) },
    });
    const { field } = fakeDocument(() => true);
    expect(await copyText("abc")).toBe(true);
    expect(field.value).toBe("abc");
    expect(field.select).toHaveBeenCalled();
    expect(field.remove).toHaveBeenCalled();
  });

  it("sem página segura nem usa `navigator.clipboard`: vai direto ao plano B", async () => {
    vi.stubGlobal("window", fakeWindow(false));
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    fakeDocument(() => true);
    expect(await copyText("abc")).toBe(true);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("seleciona o texto inteiro (o iOS ignora o select sozinho) e devolve o foco a quem o tinha", async () => {
    vi.stubGlobal("window", fakeWindow(false));
    vi.stubGlobal("navigator", {});
    const { field, previousFocus } = fakeDocument(() => true);
    await copyText("abcdef");
    expect(field.setSelectionRange).toHaveBeenCalledWith(0, 6);
    expect(previousFocus.focus).toHaveBeenCalledTimes(1);
  });

  it("devolve o foco também quando a cópia falha", async () => {
    vi.stubGlobal("window", fakeWindow(false));
    vi.stubGlobal("navigator", {});
    const { previousFocus } = fakeDocument(() => false);
    await copyText("abc");
    expect(previousFocus.focus).toHaveBeenCalledTimes(1);
  });

  it("dá false se nada copiou, e o campo temporário sempre sai da página", async () => {
    vi.stubGlobal("window", fakeWindow(false));
    vi.stubGlobal("navigator", {});
    const refused = fakeDocument(() => false);
    expect(await copyText("abc")).toBe(false);
    expect(refused.field.remove).toHaveBeenCalled();

    const thrown = fakeDocument(() => {
      throw new Error("sem permissão");
    });
    expect(await copyText("abc")).toBe(false);
    expect(thrown.field.remove).toHaveBeenCalled();
  });
});

describe("isStorageAvailable", () => {
  // O resultado é medido uma vez por carregamento da página: cada caso precisa de um módulo novo.
  const load = async () => {
    vi.resetModules();
    return (await import("./browser")).isStorageAvailable;
  };

  it("true quando dá para gravar e apagar", async () => {
    const storage = fakeStorage();
    vi.stubGlobal("localStorage", storage);
    expect((await load())()).toBe(true);
  });

  it("não deixa a chave de teste para trás", async () => {
    const removeItem = vi.fn();
    vi.stubGlobal("localStorage", { ...fakeStorage(), removeItem });
    await (
      await load()
    )();
    expect(removeItem).toHaveBeenCalledWith("sereno-probe");
  });

  it("false quando o armazenamento lança (aba anônima, dados bloqueados)", async () => {
    vi.stubGlobal("localStorage", blockedStorage);
    expect((await load())()).toBe(false);
  });

  it("false se nem existe `localStorage`", async () => {
    vi.stubGlobal("localStorage", undefined);
    expect((await load())()).toBe(false);
  });

  it("mede uma vez só", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { ...fakeStorage(), setItem });
    const check = await load();
    check();
    check();
    check();
    expect(setItem).toHaveBeenCalledTimes(1);
  });
});

describe("sessionStorage (T130)", () => {
  it("lê, grava e apaga; o que não existe dá null", () => {
    vi.stubGlobal("sessionStorage", fakeStorage({ a: "1" }));
    expect(readSession("a")).toBe("1");
    expect(readSession("b")).toBeNull();
    writeSession("b", "2");
    expect(readSession("b")).toBe("2");
    removeSession("a");
    expect(readSession("a")).toBeNull();
  });

  it("com o armazenamento bloqueado, nada lança: ler dá null e gravar e apagar não fazem nada", () => {
    vi.stubGlobal("sessionStorage", {
      ...blockedStorage,
      removeItem: () => {
        throw new DOMException("bloqueado", "SecurityError");
      },
    });
    expect(readSession("a")).toBeNull();
    expect(() => writeSession("a", "1")).not.toThrow();
    expect(() => removeSession("a")).not.toThrow();
  });
});
