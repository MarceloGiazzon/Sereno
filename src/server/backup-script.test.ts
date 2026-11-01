import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// `scripts/backup.sh` com um `pg_dump` falso no PATH: nada de Docker nem de banco, só a cifra e as recusas.
const SCRIPT = path.resolve(__dirname, "../../scripts/backup.sh");
const hasGpg = spawnSync("gpg", ["--version"]).status === 0;

const COMPLETE = [
  "-- PostgreSQL database dump",
  "CREATE TABLE instance_settings ();",
  "INSERT INTO instance_settings VALUES ('vapid', 'CHAVE-PRIVADA-SECRETA');",
  "-- PostgreSQL database dump complete",
  "--",
  "",
  "\\unrestrict abc123",
  "",
].join("\n");

let dir: string;
let fakeBin: string;
let out: string;
let key: string;

function fakePgDump(body: string, exitCode = 0) {
  const file = path.join(fakeBin, "pg_dump");
  writeFileSync(file, `#!/bin/sh\ncat <<'DUMP'\n${body}\nDUMP\nexit ${exitCode}\n`);
  chmodSync(file, 0o755);
}

function backup(env: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    ...process.env,
    PATH: `${fakeBin}:${process.env.PATH}`,
    BACKUP_PASSPHRASE_FILE: key,
    BACKUP_DIR: out,
    BACKUP_DATABASE_URL: "postgres://falso",
    ...env,
  };
  for (const name of Object.keys(base)) if (base[name] === undefined) delete base[name];
  return spawnSync("bash", [SCRIPT], { env: base as NodeJS.ProcessEnv, encoding: "utf8" });
}

const written = () => readdirSync(out);

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "sereno-backup-"));
  fakeBin = path.join(dir, "bin");
  out = path.join(dir, "out");
  key = path.join(dir, "key");
  writeFileSync(key, "frase-de-teste-longa\n");
  spawnSync("mkdir", ["-p", fakeBin]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(!hasGpg)("scripts/backup.sh", () => {
  it("grava um .sql.gpg só do dono, sem o dump em texto puro, e abre de volta com a frase", () => {
    fakePgDump(COMPLETE);
    const result = backup();
    expect(result.status).toBe(0);
    const [name, ...rest] = written();
    expect(rest).toEqual([]);
    expect(name).toMatch(/^sereno-\d{4}-\d{2}-\d{2}-\d{4}\.sql\.gpg$/);
    const file = path.join(out, name!);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(statSync(out).mode & 0o077).toBe(0); // a pasta que o script criou também é só do dono
    expect(readFileSync(file).includes("CHAVE-PRIVADA-SECRETA")).toBe(false);
    expect(result.stdout).toContain(file);

    const plain = spawnSync(
      "gpg",
      ["--batch", "--pinentry-mode", "loopback", "--passphrase-file", key, "--decrypt", file],
      { encoding: "utf8" },
    );
    expect(plain.stdout).toContain("CHAVE-PRIVADA-SECRETA");
  });

  it("outra frase não abre o arquivo", () => {
    fakePgDump(COMPLETE);
    backup();
    const file = path.join(out, written()[0]!);
    const other = path.join(dir, "outra");
    writeFileSync(other, "outra-frase\n");
    const plain = spawnSync(
      "gpg",
      ["--batch", "--pinentry-mode", "loopback", "--passphrase-file", other, "--decrypt", file],
      { encoding: "utf8" },
    );
    expect(plain.status).not.toBe(0);
    expect(plain.stdout).not.toContain("CHAVE-PRIVADA-SECRETA");
  });

  it("recusa um dump cortado, mesmo que o pg_dump saia sem erro, e não deixa arquivo", () => {
    fakePgDump("-- PostgreSQL database dump\nCREATE TABLE a ();");
    const result = backup();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("incompleto");
    expect(written()).toEqual([]);
  });

  it("recusa quando o pg_dump falha, e não deixa arquivo", () => {
    fakePgDump(COMPLETE, 1);
    const result = backup();
    expect(result.status).toBe(1);
    expect(written()).toEqual([]);
  });

  it("sem a variável da frase, ou com a frase vazia, não faz nada", () => {
    fakePgDump(COMPLETE);
    const missing = backup({ BACKUP_PASSPHRASE_FILE: undefined });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("BACKUP_PASSPHRASE_FILE");
    writeFileSync(key, "");
    const empty = backup();
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain("vazio");
    expect(spawnSync("ls", [out]).status).not.toBe(0); // nem a pasta foi criada
  });

  it("não sobrescreve um backup do mesmo minuto", () => {
    fakePgDump(COMPLETE);
    const date = path.join(fakeBin, "date");
    writeFileSync(date, "#!/bin/sh\necho 2026-01-01-0800\n");
    chmodSync(date, 0o755);
    expect(backup().status).toBe(0);
    const [name] = written();
    const before = readFileSync(path.join(out, name!));
    fakePgDump("-- PostgreSQL database dump\n-- PostgreSQL database dump complete");
    const again = backup();
    expect(again.status).toBe(1);
    expect(again.stderr).toContain("já existe");
    expect(written()).toEqual([name]);
    expect(readFileSync(path.join(out, name!)).equals(before)).toBe(true);
  });
});
