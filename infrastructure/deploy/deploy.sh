#!/usr/bin/env bash
# deploy.sh <tag>: backup, pull, migrate, up e espera saude. Se a nova versao nao
# ficar saudavel, volta a tag anterior (as migrations aplicadas permanecem).
set -euo pipefail
source "$(dirname "$0")/common.sh"

tag="${1:-}"
if ! [[ "$tag" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]]; then
  echo "uso: deploy.sh <tag>" >&2
  exit 1
fi

previous="$(sed -n 's/^IMAGE_TAG=//p' "$ENV_FILE" | tail -n 1 | tr -d '\r')"
export IMAGE_TAG="$tag"

# SKIP_PULL=1: imagens ja presentes na maquina (ensaio local).
if [ "$(env_value SKIP_PULL)" != '1' ]; then
  compose pull
fi

compose up -d --wait postgres
bash "$DEPLOY_DIR/backup.sh"
compose run --rm --no-deps -T api node dist/migrate.mjs

up() {
  compose up -d --wait --wait-timeout 180 &&
    # O Caddyfile pode ter mudado sem o container ser recriado.
    compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile
}

if ! up; then
  echo "A versao $tag nao ficou saudavel." >&2
  compose logs --tail 40 api web caddy >&2 || true
  if [ -n "$previous" ] && [ "$previous" != "$tag" ]; then
    echo "Voltando para $previous." >&2
    export IMAGE_TAG="$previous"
    up
  fi
  exit 1
fi

# Grava so o que deu certo, para os proximos comandos e o proximo rollback.
if grep -q '^IMAGE_TAG=' "$ENV_FILE"; then
  sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$tag/" "$ENV_FILE"
else
  printf '\nIMAGE_TAG=%s\n' "$tag" >>"$ENV_FILE"
fi
echo "Versao $tag no ar."
