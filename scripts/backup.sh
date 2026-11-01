#!/usr/bin/env bash
# Backup cifrado do banco do Sereno: um arquivo `sereno-AAAA-MM-DD-HHMM.sql.gpg`.
#
# O dump leva a chave VAPID privada (quem a tem manda avisos como a instância), então nunca sai em
# texto puro. A cifra é simétrica (gpg, AES-256) com uma frase que fica num arquivo seu, longe do
# backup: sem ela o arquivo não abre, e ninguém a recupera.
#
#   BACKUP_PASSPHRASE_FILE  arquivo com a frase (obrigatório). Para criar uma:
#                             (umask 077; openssl rand -base64 32 > ~/.sereno-backup-key)
#   BACKUP_DIR              onde gravar (padrão: a pasta atual)
#   BACKUP_DATABASE_URL     se definida, `pg_dump` lê desta conexão (a da Neon: use a direta,
#                           `DATABASE_URL_UNPOOLED`; o `pg_dump` local precisa ser da versão 17 ou mais)
#   COMPOSE_FILE            sem a URL, o dump vem do serviço `db` deste compose
#                           (padrão: deploy/docker-compose.prod.yml)
#
# Mandar o arquivo para fora da máquina (outro disco, outra nuvem) fica com você.
# Restaurar: veja "Backup" em docs/self-hosting.md.
set -euo pipefail
umask 077

die() {
  echo "backup: $*" >&2
  exit 1
}

pass="${BACKUP_PASSPHRASE_FILE:-}"
[ -n "$pass" ] || die "defina BACKUP_PASSPHRASE_FILE (o arquivo com a frase da cifra)"
[ -s "$pass" ] || die "$pass não existe ou está vazio"
command -v gpg >/dev/null || die "gpg não encontrado"

dir="${BACKUP_DIR:-.}"
mkdir -p "$dir"
out="$dir/sereno-$(date -u +%F-%H%M).sql.gpg"
[ ! -e "$out" ] || die "$out já existe (espere um minuto ou mude BACKUP_DIR)"
tmp="$(mktemp "$dir/.sereno-backup.XXXXXX")"
trap 'rm -f "$tmp"' EXIT

gpg_pass=(--batch --yes --pinentry-mode loopback --passphrase-file "$pass")

dump() {
  if [ -n "${BACKUP_DATABASE_URL:-}" ]; then
    command -v pg_dump >/dev/null || die "pg_dump não encontrado (instale o cliente do Postgres 17)"
    pg_dump --clean --if-exists --no-owner "$BACKUP_DATABASE_URL"
  else
    docker compose -f "${COMPOSE_FILE:-deploy/docker-compose.prod.yml}" exec -T db \
      pg_dump -U sereno --clean --if-exists sereno
  fi
}

dump | gpg "${gpg_pass[@]}" --symmetric --cipher-algo AES256 --output "$tmp" ||
  die "o dump ou a cifra falhou; nada foi gravado"

# Só vale se abre de volta com a mesma frase e o dump chegou ao fim: um pg_dump cortado no meio
# (conexão caída, disco cheio) cifra sem erro e só se descobriria na hora de restaurar. O marcador
# não é a última linha: o pg_dump 17 ainda acrescenta `\unrestrict` e linhas em branco depois dele.
if ! gpg "${gpg_pass[@]}" --decrypt "$tmp" 2>/dev/null | tail -n 8 | grep -q "PostgreSQL database dump complete"; then
  die "o arquivo cifrado não abre de volta ou o dump está incompleto; nada foi gravado"
fi

mv "$tmp" "$out"
trap - EXIT
echo "backup: $out ($(wc -c <"$out") bytes)"
