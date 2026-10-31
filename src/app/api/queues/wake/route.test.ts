import { beforeEach, describe, expect, it, vi } from "vitest";

const { runWake, captured } = vi.hoisted(() => ({
  runWake: vi.fn(),
  captured: { body: undefined as (() => Promise<void>) | undefined },
}));
vi.mock("@/server/jobs/wake", () => ({ runWake: () => runWake() }));
const vercel = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("@/server/env", () => ({ env: () => ({ VERCEL: vercel.value }) }));
// O SDK devolve a rota que valida a chamada da fila; aqui só interessa o que o corpo dela faz.
vi.mock("@vercel/queue", () => ({
  handleCallback: (fn: () => Promise<void>) => {
    captured.body = fn;
    return async () => {
      await fn();
      return new Response(null, { status: 200 });
    };
  },
}));

import { POST } from "./route";

const request = () => new Request("http://127.0.0.1:3000/api/queues/wake", { method: "POST" });

describe("POST /api/queues/wake", () => {
  beforeEach(() => runWake.mockReset().mockResolvedValue({ sent: 0 }));

  it("fora da Vercel a rota não existe, nada roda e o cliente da fila nem é criado", async () => {
    vercel.value = undefined;
    expect((await POST(request())).status).toBe(404);
    expect(runWake).not.toHaveBeenCalled();
    expect(captured.body).toBeUndefined();
  });

  it("um navegador de outro site é barrado, na Vercel ou não", async () => {
    vercel.value = "1";
    const crossSite = new Request("http://127.0.0.1:3000/api/queues/wake", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect((await POST(crossSite)).status).toBe(403);
    expect(runWake).not.toHaveBeenCalled();
  });

  it("na Vercel a mensagem acorda a aplicação, que decide tudo pelo banco e pelo relógio", async () => {
    vercel.value = "1";
    expect((await POST(request())).status).toBe(200);
    expect(runWake).toHaveBeenCalledOnce();
    expect(captured.body!.length).toBe(0); // o corpo não recebe a mensagem: nada vindo da fila é usado
  });
});
