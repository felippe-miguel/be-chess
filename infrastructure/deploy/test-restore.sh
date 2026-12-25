#!/usr/bin/env bash
# Restaura um backup (o mais novo, sem argumento) num banco temporario, confere
# e apaga. Nao toca no banco em uso.
set -euo pipefail
source "$(dirname "$0")/common.sh"

BACKUP_DIR="$(env_value BACKUP_DIR "$HOME/bechess-backups")"
file="${1:-$(ls -1 "$BACKUP_DIR"/bechess-*.dump 2>/dev/null | sort | tail -n 1)}"
if [ ! -f "$file" ]; then
  echo "Nenhum backup para testar." >&2
  exit 1
fi

database="chesslab_check_$$"
trap 'psql_admin "drop database if exists $database with (force)" >/dev/null' EXIT

psql_admin "create database $database"
compose exec -T postgres pg_restore -U chesslab -d "$database" --exit-on-error <"$file"

query() {
  compose exec -T postgres psql -U chesslab -d "$database" -v ON_ERROR_STOP=1 -qAt -c "$1"
}
migrations="$(query 'select count(*) from drizzle.__drizzle_migrations')"
if [ "$migrations" -lt 1 ]; then
  echo "Backup sem migrations: nao e um banco do ChessLab." >&2
  exit 1
fi
counts="$(query "select (select count(*) from players) || ' jogadores, ' || (select count(*) from games) || ' partidas'")"
echo "OK: $file restaura ($migrations migrations, $counts)."
