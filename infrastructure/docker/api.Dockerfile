# Imagem da API: constroi um bundle e roda so ele (ADR-023).
#
# O estagio de runtime nao tem pnpm, nao tem `node_modules`, nao tem
# TypeScript e nao tem o codigo-fonte — apenas dois arquivos `.mjs` gerados
# pelo esbuild e as migrations. Isto NAO revoga o ADR-001: em
# desenvolvimento os pacotes continuam sendo consumidos como fonte TS via
# `tsx` e Vite; o bundle existe so para a imagem, onde pagar o custo do
# `tsx` no boot e carregar `devDependencies` em producao nao se justifica.

FROM node:24-slim AS base
WORKDIR /app

# `corepack install` reads the "packageManager" field (with its sha512 hash)
# from the package.json in the current directory to decide which exact
# pnpm build to fetch and activate, so the root manifest has to be present
# before this runs. This is what makes the pinned pnpm version (not
# whatever "latest" corepack would otherwise shim) the one actually used.
COPY package.json ./
RUN corepack enable pnpm && corepack install

FROM base AS deps
# Copy only the manifests needed to resolve the workspace graph first, so
# this layer is cached independently of application source changes.
# `tsconfig.base.json` entra junto dos manifestos porque todo tsconfig de
# pacote o estende (`"extends": "../../tsconfig.base.json"`). Sem ele, o
# esbuild falha ao resolver o extends em tempo de build.
COPY pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/chess-core/package.json packages/chess-core/package.json
COPY packages/chess-engine/package.json packages/chess-engine/package.json
COPY packages/game-domain/package.json packages/game-domain/package.json
COPY packages/database/package.json packages/database/package.json
RUN corepack pnpm install --frozen-lockfile --filter @chesslab/api...

FROM deps AS build
COPY apps/api apps/api
COPY packages/chess-core packages/chess-core
COPY packages/game-domain packages/game-domain
COPY packages/database packages/database
RUN corepack pnpm --filter @chesslab/api build

# Runtime continua em slim (Debian), e nao em Alpine, pela razao registrada em
# "Decisoes pendentes > Engine nativa (M6)" do ARCHITECTURE.md: o binario
# nativo do Stockfish ainda vai entrar, e musl daria dor de cabeca. O bundle em
# si e JavaScript puro e rodaria em Alpine — trocar a base e uma economia
# possivel DEPOIS que a M6 definir se a engine mora nesta imagem ou na propria.
FROM node:24-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
EXPOSE 3000

# Versao reportada pelo `/health`. E um ARG porque o bundle nao tem como ler o
# `package.json` em runtime (ele nao esta na imagem).
ARG API_VERSION=0.0.0
ENV API_VERSION=${API_VERSION}

COPY --from=build /app/apps/api/dist ./dist
# As migrations entram na imagem de proposito, para que aplica-las seja o mesmo
# comando em qualquer deploy:
#   docker compose run --rm api node dist/migrate.mjs
# `MIGRATIONS_DIR` tem default relativo a WORKDIR, entao este caminho basta.
COPY infrastructure/migrations ./infrastructure/migrations

USER node

HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/v1/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node", "dist/server.mjs"]
