import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Fora do app: protótipo estático, spike de aparelhos e artefatos gerados.
    "mockup/**",
    "spikes/**",
    "coverage/**",
    "drizzle/**",
    "playwright-report/**",
    "test-results/**",
  ]),

  // Fronteiras de 02-arquitetura.md
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next",
                "next/*",
                "react",
                "react-dom",
                "drizzle-orm",
                "drizzle-orm/*",
                "postgres",
                "web-push",
              ],
              message: "src/core é puro.",
            },
            {
              group: ["@/server/*", "@/app/*", "@/components/*"],
              message: "src/core não depende de camadas externas.",
            },
          ],
        },
      ],
      "no-restricted-globals": ["error", { name: "fetch", message: "Sem I/O no core." }],
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Configuração entra por parâmetro." },
        { object: "Date", property: "now", message: "Receba `now` por parâmetro." },
        { object: "Math", property: "random", message: "Use RandomSource (core/random.ts)." },
      ],
    },
  },
  {
    files: ["src/server/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom"], message: "src/server não usa React." },
            {
              group: ["@/components/*", "@/app/*"],
              message: "src/server não depende da interface.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            // Um `!@/server/views/*` depois de `@/server/*` não reinclui nada: o diretório já foi excluído.
            {
              group: ["@/server/**", "!@/server/views", "!@/server/views/**"],
              message: "Componentes não acessam o servidor.",
            },
            {
              group: ["@/server/views/**"],
              allowTypeImports: true,
              message: "Componentes só importam tipos de src/server/views (use `import type`).",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
