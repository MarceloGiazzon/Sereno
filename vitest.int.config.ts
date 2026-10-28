import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["src/**/*.int.test.ts"],
    environment: "node",
    // Os arquivos compartilham um único banco: um de cada vez.
    fileParallelism: false,
    setupFiles: ["src/server/test/setup-db.ts"],
  },
});
