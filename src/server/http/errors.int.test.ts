import { describe, expect, it, vi } from "vitest";
import { db } from "../db/client";
import * as invitesRepo from "../repos/invites";
import { handle } from "./errors";

// O erro de verdade do Drizzle (0.45) traz os valores da consulta na `message`, no `stack` e em `params`, e o do Postgres,
// no `detail`. Este teste usa o banco para o formato não mudar sem ninguém ver numa atualização (checklist do M9, 07).

describe("handle() com um erro real do banco", () => {
  it("o log não leva o código do convite, o rótulo nem o id da playlist", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handle(async () => {
      await invitesRepo.insert(db, {
        playlistId: "3f2b8c1e-5d4a-4e7b-9c0d-1a2b3c4d5e6f",
        code: "CODIGO_DO_CONVITE_EM_TEXTO",
        label: "ROTULO_PESSOAL",
      });
      return Response.json({});
    })();
    expect(response.status).toBe(500);

    // Sem o resumo o teste seria vazio: a consulta e a restrição estão lá, os valores não.
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).toContain("Failed query: insert into");
    expect(logged).toContain("invites_playlist_id_playlists_id_fk");
    for (const secret of ["CODIGO_DO_CONVITE_EM_TEXTO", "ROTULO_PESSOAL", "3f2b8c1e-5d4a-4e7b"]) {
      expect(logged, secret).not.toContain(secret);
    }
    spy.mockRestore();
  });
});
