# Carregado pelos scripts de deploy (`source`). Le a configuracao do `.env`
# deste diretorio; variavel ja definida no ambiente vence.

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$DEPLOY_DIR/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$DEPLOY_DIR/.env}"

if [ ! -f "$ENV_FILE" ]; then
  echo "Falta $ENV_FILE (copie de .env.example)." >&2
  exit 1
fi

# Valor de uma chave: ambiente, senao o arquivo, senao o segundo argumento.
env_value() {
  local value="${!1:-}"
  if [ -z "$value" ]; then
    value="$(sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r')"
  fi
  printf '%s' "${value:-${2:-}}"
}

compose() {
  docker compose -f "$ROOT_DIR/docker-compose.prod.yml" --env-file "$ENV_FILE" "$@"
}

# psql no banco de manutencao, para criar, apagar e renomear bancos.
psql_admin() {
  compose exec -T postgres psql -U chesslab -d postgres -v ON_ERROR_STOP=1 -qAt -c "$1"
}
