import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

// `public/sw.js` roda no navegador, fora do Next. Aqui ele é executado de verdade, num `vm`, com um
// `self` falso que guarda os ouvintes e registra o que o service worker pede ao navegador.

const SOURCE = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
const ORIGIN = "https://sereno.example";

type Handler = (event: unknown) => void;
interface FakeClient {
  url: string;
  focus: ReturnType<typeof vi.fn>;
}

function load(clients: FakeClient[] = []) {
  const handlers: Record<string, Handler> = {};
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: ORIGIN },
    skipWaiting: vi.fn(),
    addEventListener: (type: string, handler: Handler) => {
      handlers[type] = handler;
    },
    registration: {
      showNotification: (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: {
      claim: vi.fn(() => Promise.resolve()),
      matchAll: vi.fn(() => Promise.resolve(clients)),
      openWindow: (url: string) => {
        opened.push(url);
        return Promise.resolve(null);
      },
    },
  };
  vm.runInNewContext(SOURCE, { self, URL, JSON, Promise });
  return { self, handlers, shown, opened };
}

/** Um evento `push` ou `notificationclick`; devolve também o que foi entregue a `waitUntil`. */
function fire(handler: Handler | undefined, event: Record<string, unknown>) {
  const waits: Promise<unknown>[] = [];
  handler?.({ ...event, waitUntil: (promise: Promise<unknown>) => waits.push(promise) });
  return Promise.all(waits);
}

const pushOf = (payload: unknown) => ({ data: { json: () => payload } });
const click = (data: unknown) => ({ notification: { close: vi.fn(), data } });

describe("service worker", () => {
  it("não escuta `fetch`: sem cache, a página do ouvinte sempre vem do servidor", () => {
    const { handlers } = load();
    expect(Object.keys(handlers).sort()).toEqual([
      "activate",
      "install",
      "notificationclick",
      "push",
    ]);
  });

  it("assume o controle assim que instala e ativa", async () => {
    const { self, handlers } = load();
    handlers.install!({});
    expect(self.skipWaiting).toHaveBeenCalledOnce();
    await fire(handlers.activate, {});
    expect(self.clients.claim).toHaveBeenCalledOnce();
  });

  describe("push", () => {
    it("mostra título, texto, ícones, endereço e tag que o servidor mandou", async () => {
      const { handlers, shown } = load();
      await fire(
        handlers.push,
        pushOf({
          title: "Uma nova música chegou",
          body: "Faixa 3 de “Doze canções”",
          url: `${ORIGIN}/p/doze-k7qx9m2p`,
          tag: "doze-k7qx9m2p",
        }),
      );
      expect(shown).toHaveLength(1);
      expect(shown[0]!.title).toBe("Uma nova música chegou");
      expect(shown[0]!.options).toEqual({
        body: "Faixa 3 de “Doze canções”",
        icon: "/icons/icon-192.png",
        badge: "/icons/badge-72.png",
        data: { url: `${ORIGIN}/p/doze-k7qx9m2p` },
        tag: "doze-k7qx9m2p",
        renotify: true,
      });
    });

    it("renotify só junto com a tag (o navegador lança erro sem ela)", async () => {
      const { handlers, shown } = load();
      await fire(handlers.push, pushOf({ title: "Oi" }));
      expect(shown[0]!.options.tag).toBeUndefined();
      expect(shown[0]!.options.renotify).toBe(false);
    });

    it("sem payload, com payload que não é JSON ou com JSON que não é objeto: aviso genérico", async () => {
      for (const event of [
        {},
        { data: { json: () => JSON.parse("{nope") } },
        pushOf(null),
        pushOf("texto"),
        pushOf(42),
      ]) {
        const { handlers, shown } = load();
        await fire(handlers.push, event);
        expect(shown, JSON.stringify(event)).toHaveLength(1);
        expect(shown[0]!.title).toBe("Sereno");
        expect(shown[0]!.options.body).toBe("");
        expect(shown[0]!.options.data).toEqual({ url: `${ORIGIN}/` });
      }
    });

    it("só guarda endereços do próprio site: qualquer outro vira a página inicial", async () => {
      for (const url of [
        "https://evil.example/p/x",
        "javascript:alert(1)",
        "//evil.example/x",
        "http://sereno.example/p/x",
        `${ORIGIN}.evil.example/`,
        42,
        {},
      ]) {
        const { handlers, shown } = load();
        await fire(handlers.push, pushOf({ title: "t", url }));
        expect(shown[0]!.options.data, String(url)).toEqual({ url: `${ORIGIN}/` });
      }
    });

    it("aceita endereço relativo e o resolve para o site", async () => {
      const { handlers, shown } = load();
      await fire(handlers.push, pushOf({ title: "t", url: "/p/doze-k7qx9m2p" }));
      expect(shown[0]!.options.data).toEqual({ url: `${ORIGIN}/p/doze-k7qx9m2p` });
    });
  });

  describe("notificationclick", () => {
    const target = `${ORIGIN}/p/doze-k7qx9m2p`;

    it("fecha o aviso e abre uma janela se a playlist não estava aberta", async () => {
      const { handlers, opened } = load([{ url: `${ORIGIN}/outra`, focus: vi.fn() }]);
      const event = click({ url: target });
      await fire(handlers.notificationclick, event);
      expect(event.notification.close).toHaveBeenCalledOnce();
      expect(opened).toEqual([target]);
    });

    it("se a aba da playlist já está aberta, só a traz para a frente", async () => {
      const open: FakeClient = { url: target, focus: vi.fn(() => Promise.resolve()) };
      const other: FakeClient = { url: `${ORIGIN}/outra`, focus: vi.fn() };
      const { handlers, opened, self } = load([other, open]);
      await fire(handlers.notificationclick, click({ url: target }));
      expect(open.focus).toHaveBeenCalledOnce();
      expect(other.focus).not.toHaveBeenCalled();
      expect(opened).toEqual([]);
      expect(self.clients.matchAll).toHaveBeenCalledWith({
        type: "window",
        includeUncontrolled: true,
      });
    });

    it("endereço de fora (ou ausente) nunca é aberto: vai para a página inicial", async () => {
      for (const data of [{ url: "https://evil.example/" }, {}, null, undefined]) {
        const { handlers, opened } = load();
        await fire(handlers.notificationclick, click(data));
        expect(opened, JSON.stringify(data)).toEqual([`${ORIGIN}/`]);
      }
    });
  });
});
