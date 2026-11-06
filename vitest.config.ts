import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.int.test.ts"],
    environment: "node",
    // As propriedades e as varreduras de vazamento (fast-check, dias e horas inteiros) levam de 1 a 3 s com a máquina
    // livre e passam de 5 s sob `--coverage` ou com muitos arquivos em paralelo: o padrão de 5 s as derrubava à toa.
    testTimeout: 20_000,
    coverage: { provider: "v8", include: ["src/core/**"], thresholds: { lines: 90, branches: 85 } },
  },
});
