#!/bin/bash
# Atualiza o be-chess no homelab a partir do remoto do GitHub.
#
# Roda NO SERVIDOR, como felippe (precisa do grupo docker, nao de root):
#   bash /mnt/storage/docker/bechess/app/scripts/atualizar-no-homelab.sh
#
# Diferenca em relacao ao script equivalente do be-finance: aqui as imagens
# sao CONSTRUIDAS no servidor, nao baixadas de um registry. O build do web roda
# o Vite, e o do api roda pnpm install — num i7-3610QM com turbo desligado isso
# leva minutos e esquenta. Por isso o script:
#   - so constroi se o git trouxe commit novo (ou com --forcar)
#   - mede e reporta o tempo e a temperatura no fim
#
# Ordem, parando no primeiro erro:
#   1. git pull --ff-only
#   2. valida o compose combinado ANTES de encostar nos containers
#   3. pg_dumpall de seguranca
#   4. docker compose build
#   5. sobe o banco, aplica migrations, sobe o resto
#   6. confere health e que nenhuma porta vazou para a LAN
set -euo pipefail

APP=$(cd "$(dirname "$0")/.." && pwd)
DADOS=$(dirname "$APP")
cd "$APP"

FORCAR=0
[ "${1:-}" = "--forcar" ] && FORCAR=1

log()  { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }
temp() { sensors 2>/dev/null | awk '/Package id 0/{print $4}'; }

log "diretorio do app: $APP"

# --- 1. git -----------------------------------------------------------------
if [ -n "$(git status --porcelain)" ]; then
  echo "ERRO: ha alteracoes locais em $APP. Resolva antes de atualizar:" >&2
  git status --short >&2
  exit 1
fi

ANTES=$(git rev-parse --short HEAD)
log "HEAD atual: $ANTES  (CPU $(temp))"
git pull --ff-only
DEPOIS=$(git rev-parse --short HEAD)

if [ "$ANTES" = "$DEPOIS" ] && [ "$FORCAR" -eq 0 ]; then
  log "nada novo no remoto — nao vale pagar um build. Use --forcar se quiser."
  docker compose ps --format '  {{.Service}}\t{{.Status}}'
  exit 0
fi
[ "$ANTES" != "$DEPOIS" ] && { log "atualizado: $ANTES -> $DEPOIS"; git --no-pager log --oneline "$ANTES..$DEPOIS"; }

# --- 2. validar o compose ANTES de mexer nos containers ---------------------
log "validando o compose combinado"
docker compose config --quiet
log "compose valido"

# --- 3. dump de seguranca ---------------------------------------------------
if [ "$(docker inspect -f '{{.State.Running}}' bechess_postgres 2>/dev/null)" = "true" ]; then
  mkdir -p "$DADOS/dump"
  ARQ="$DADOS/dump/pre-atualizacao-$(date +%Y%m%d-%H%M%S).sql.gz"
  log "dump de seguranca em $ARQ"
  # SEM "-t": um TTY faria o Docker traduzir LF para CRLF e corromper o dump.
  docker exec bechess_postgres pg_dumpall --clean --if-exists --username=chesslab \
    | gzip > "$ARQ"
  chmod 600 "$ARQ"
  log "dump ok ($(du -h "$ARQ" | cut -f1))"
  ls -1t "$DADOS"/dump/pre-atualizacao-*.sql.gz 2>/dev/null | tail -n +6 | xargs -r rm -f
else
  log "bechess_postgres nao esta no ar — seguindo sem dump"
fi

# --- 4. build ---------------------------------------------------------------
log "construindo as imagens (demora; CPU $(temp))"
INICIO=$SECONDS
docker compose build
log "build terminou em $(( (SECONDS-INICIO)/60 ))m$(( (SECONDS-INICIO)%60 ))s  (CPU $(temp))"

# --- 5. banco, migrations, resto -------------------------------------------
log "subindo o banco"
docker compose up -d postgres
docker compose exec -T postgres sh -c 'until pg_isready -U chesslab -d chesslab; do sleep 1; done' >/dev/null
log "aplicando migrations"
# Roda DENTRO da rede do compose: no servidor o Postgres nao tem porta no host.
# As migrations estao na imagem do api (ver api.Dockerfile).
docker compose run --rm --no-deps api \
  corepack pnpm --filter @chesslab/database exec drizzle-kit migrate
log "subindo o resto"
docker compose up -d

# --- 6. conferencia ---------------------------------------------------------
sleep 20
log "estado dos containers:"
docker compose ps --format '  {{.Service}}\t{{.Status}}'

log "health da api (pela rede interna):"
docker compose exec -T api node -e \
  "fetch('http://localhost:3000/api/v1/health').then(r=>r.text()).then(t=>console.log(t))"

log "site pelo Traefik:"
curl -fsS -o /dev/null -w "  chess.home.arpa -> HTTP %{http_code}\n" \
  -H "Host: chess.home.arpa" http://127.0.0.1/

VAZOU=$(docker compose ps --format '{{.Names}} {{.Ports}}' | grep '0.0.0.0' || true)
if [ -n "$VAZOU" ]; then
  echo "ATENCAO: container do be-chess publicando porta na LAN:" >&2
  echo "$VAZOU" >&2
  exit 1
fi
log "nenhuma porta publicada na LAN — ok"
log "pronto  (CPU $(temp))"
