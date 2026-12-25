#!/usr/bin/env bash
# pg_dump -Fc com retencao; copia para fora se RCLONE_REMOTE existir. Qualquer
# falha sai com codigo != 0 ANTES de apagar backup antigo.
set -euo pipefail
source "$(dirname "$0")/common.sh"

BACKUP_DIR="$(env_value BACKUP_DIR "$HOME/bechess-backups")"
BACKUP_KEEP="$(env_value BACKUP_KEEP 14)"
RCLONE_REMOTE="$(env_value RCLONE_REMOTE)"

if ! [[ "$BACKUP_KEEP" =~ ^[1-9][0-9]*$ ]]; then
  echo "BACKUP_KEEP precisa ser um inteiro positivo." >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_DIR"
file="$BACKUP_DIR/bechess-$(date -u +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$file.part"' EXIT

compose exec -T postgres pg_dump -U chesslab -d chesslab -Fc >"$file.part"
# Arquivo vazio ou truncado no cabecalho nao passa.
compose exec -T postgres pg_restore --list <"$file.part" >/dev/null
mv "$file.part" "$file"
echo "Backup gravado em $file"

if [ -n "$RCLONE_REMOTE" ]; then
  rclone copy "$file" "$RCLONE_REMOTE"
  echo "Copiado para $RCLONE_REMOTE"
fi

# O nome carrega a data, entao a ordem alfabetica e a cronologica.
ls -1 "$BACKUP_DIR"/bechess-*.dump | sort -r | tail -n +$((BACKUP_KEEP + 1)) |
  while IFS= read -r old; do
    rm -f -- "$old"
  done
