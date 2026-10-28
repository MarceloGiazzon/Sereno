// Uso: pnpm seed:json caminho/do/arquivo.json
// Cria uma playlist a partir de um JSON (formato em docs/implementacao/03-modelo-de-dados.md)
// e imprime os links público e de edição. Cada execução cria uma playlist nova.

import { readFileSync } from "node:fs";
import { z, ZodError } from "zod";
import { closeDb } from "../src/server/db/client";
import { seedPlaylistFromJson } from "../src/server/services/seed";

async function main(): Promise<number> {
  const file = process.argv[2];
  if (!file) {
    console.error("Uso: pnpm seed:json <arquivo.json>");
    return 2;
  }

  let input: unknown;
  try {
    input = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    console.error(`Não consegui ler ${file}: ${err instanceof Error ? err.message : String(err)}`);
    return 2;
  }

  try {
    const result = await seedPlaylistFromJson(input);
    const draftNote = result.status === "draft" ? "  (rascunho: só abre depois de publicar)" : "";
    console.log(
      `Playlist criada: ${result.trackCount} faixas, ${result.status === "published" ? "publicada" : "rascunho"}.`,
    );
    console.log(`Link público: ${result.publicUrl}${draftNote}`);
    console.log(`Link de edição: ${result.editUrl}`);
    console.log("Guarde o link de edição: ele é a única forma de editar a playlist.");
    return 0;
  } catch (err) {
    if (err instanceof ZodError) {
      console.error(`O JSON não é válido:\n${z.prettifyError(err)}`);
      return 1;
    }
    throw err;
  } finally {
    await closeDb();
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
