import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvForTests } from "./server/env";

const calls: string[] = [];
vi.mock("./server/db/migrate", () => ({
  runMigrations: vi.fn(async () => {
    calls.push("migrate:start");
    await new Promise((resolve) => setTimeout(resolve, 5));
    calls.push("migrate:end");
  }),
}));
vi.mock("./server/jobs/scheduler", () => ({
  startScheduler: vi.fn(() => calls.push("scheduler")),
}));

const { register } = await import("./instrumentation");

describe("register", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubEnv("DATABASE_URL", "postgres://u:p@127.0.0.1:5432/db");
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("RUN_MIGRATIONS_ON_START", "");
    vi.stubEnv("INTERNAL_SCHEDULER", "");
    vi.stubEnv("VERCEL", "");
    resetEnvForTests();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    resetEnvForTests();
  });

  it("no Docker, aplica as migrations até o fim antes de ligar o agendador", async () => {
    vi.stubEnv("RUN_MIGRATIONS_ON_START", "1");
    vi.stubEnv("INTERNAL_SCHEDULER", "1");
    await register();
    expect(calls).toEqual(["migrate:start", "migrate:end", "scheduler"]);
  });

  it("sem RUN_MIGRATIONS_ON_START, não mexe no banco", async () => {
    await register();
    expect(calls).toEqual(["scheduler"]);
  });

  it("na Vercel, sem agendador por padrão; INTERNAL_SCHEDULER=0 também desliga", async () => {
    vi.stubEnv("VERCEL", "1");
    resetEnvForTests();
    await register();
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("INTERNAL_SCHEDULER", "0");
    resetEnvForTests();
    await register();
    expect(calls).toEqual([]);
  });

  it("fora do runtime Node (edge), não faz nada", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("RUN_MIGRATIONS_ON_START", "1");
    await register();
    expect(calls).toEqual([]);
  });

  it("se a migration falha, encerra o processo para o Docker reiniciar, sem ligar o agendador", async () => {
    const { runMigrations } = await import("./server/db/migrate");
    vi.mocked(runMigrations).mockRejectedValueOnce(new Error("sem banco"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    // O `process.exit` de verdade derrubaria o vitest; o falso interrompe o `register` como o real.
    const exit = vi.spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`exit ${code}`);
    });
    vi.stubEnv("RUN_MIGRATIONS_ON_START", "1");
    vi.stubEnv("INTERNAL_SCHEDULER", "1");
    await expect(register()).rejects.toThrow("exit 1");
    expect(exit).toHaveBeenCalledWith(1);
    expect(error.mock.calls[0]?.[1]).toEqual(new Error("sem banco"));
    expect(calls).toEqual([]);
  });
});
