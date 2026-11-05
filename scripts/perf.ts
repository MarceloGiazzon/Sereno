// Uso: pnpm perf   (T53)
// Mede a página do ouvinte (celular) com o Lighthouse CI e confere o orçamento de
// `lighthouserc.json`. Precisa de um build de produção (`pnpm build`) e do banco; o `pnpm perf`
// já faz o build. Semeia uma playlist, sobe `next start`, mede e apaga a playlist no fim.

import { spawn } from "node:child_process";
import { DateTime } from "luxon";
import { closeDb } from "../src/server/db/client";
import { deletePlaylist } from "../src/server/services/editor";
import { seedPlaylistFromJson } from "../src/server/services/seed";
import { tokenKey } from "../src/server/http/editor-key";

const PORT = 3100;

/**
 * Uma playlist em UTC no estado mais cheio da página: a faixa 1 liberada há 12 h (cartão de hoje,
 * com letra e tradução), a faixa 2 em revelação daqui a 12 h (bilhete embaralhado) e a 3 fechada.
 * Parte do relógio de agora, então o estado é o mesmo em qualquer dia e hora.
 */
function playlist(now: DateTime) {
  const next = now.toUTC().plus({ hours: 12 });
  return {
    title: "Playlist de medição",
    description: "Medição de desempenho (pnpm perf).",
    creatorName: "Ana",
    timezone: "UTC",
    releaseTime: next.toFormat("HH:mm"),
    startDate: next.minus({ days: 1 }).toFormat("yyyy-LL-dd"),
    calendarMode: "fixed",
    dayLengthSeconds: 86_400,
    publish: true,
    tracks: [
      {
        url: "https://www.youtube.com/watch?v=jNQXAC9IVRw",
        altUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC",
        title: "Primeiro café",
        artist: "Banda Norte",
        note: "Comecei esta playlist num domingo de manhã, com o café ainda quente e a janela aberta.",
        lyrics: { lang: "pt-BR", body: "Acordo devagar\ne o dia ainda não sabe meu nome." },
        translation: {
          lang: "es",
          body: "Despierto despacio\ny el día todavía no sabe mi nombre.",
        },
      },
      {
        url: "https://youtu.be/dQw4w9WgXcQ",
        title: "Rua sem pressa",
        artist: "Coletivo Marés",
        note: "Para ouvir caminhando, sem destino e sem olhar o relógio nem uma vez.",
      },
      {
        url: "https://music.youtube.com/watch?v=9bZkp7q19f0",
        title: "Último trem",
        artist: "Lua de Julho",
        note: "Esta fecha o primeiro fim de semana: guarde o volume para a parte final.",
      },
    ],
  };
}

function run(command: string, args: string[]): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function main(): Promise<number> {
  const seeded = await seedPlaylistFromJson(playlist(DateTime.now()));
  try {
    return await run("pnpm", [
      "exec",
      "lhci",
      "autorun",
      "--config=lighthouserc.json",
      `--collect.url=http://127.0.0.1:${PORT}/p/${seeded.slug}`,
      `--collect.startServerCommand=node node_modules/next/dist/bin/next start -H 127.0.0.1 -p ${PORT}`,
    ]);
  } finally {
    await deletePlaylist(tokenKey(seeded.editToken));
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
