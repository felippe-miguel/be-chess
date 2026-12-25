#!/usr/bin/env bash
# Substitui o banco pelo conteudo de um backup. Restaura primeiro num banco a
# parte: se o arquivo estiver ruim, o atual fica intacto.
set -euo pipefail
source "$(dirname "$0")/common.sh"

file="${1:-}"
if [ ! -f "$file" ]; then
  echo "uso: restore.sh <arquivo.dump>" >&2
  exit 1
fi

echo "Isto APAGA o banco atual e coloca no lugar o conteudo de $file."
read -r -p 'Digite RESTAURAR para continuar: ' answer
if [ "$answer" != 'RESTAURAR' ]; then
  echo 'Cancelado.' >&2
  exit 1
fi

staging=chesslab_restore
trap 'psql_admin "drop database if exists $staging with (force)" >/dev/null 2>&1 || true' EXIT

psql_admin "drop database if exists $staging with (force)"
psql_admin "create database $staging"
compose exec -T postgres pg_restore -U chesslab -d "$staging" --exit-on-error <"$file"

compose stop web api
psql_admin 'drop database chesslab with (force)'
psql_admin "alter database $staging rename to chesslab"
# Um backup mais antigo que o codigo ainda precisa das migrations novas.
compose run --rm --no-deps -T api node dist/migrate.mjs
compose up -d --wait
echo 'Banco restaurado.'
