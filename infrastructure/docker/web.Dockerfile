# Instalar e construir rodam na plataforma de quem constroi: a saida e JavaScript
# puro, e assim a imagem ARM nao precisa de emulacao (ADR-051).
FROM --platform=$BUILDPLATFORM node:24-slim AS base
WORKDIR /app

# `corepack install` reads the "packageManager" field (with its sha512 hash)
# from the package.json in the current directory, so it must be present
# before this runs. That's what makes the pinned pnpm version (not
# whatever "latest" corepack would otherwise shim) the one actually used.
COPY package.json ./
RUN corepack enable pnpm && corepack install

FROM base AS deps
# `tsconfig.base.json` entra junto dos manifestos porque todo tsconfig de
# pacote o estende (`"extends": "../../tsconfig.base.json"`). Sem ele, o
# esbuild do Vite e o `tsx` falham ao resolver o extends em tempo de build
# e de execucao, respectivamente.
COPY pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/chess-core/package.json packages/chess-core/package.json
COPY packages/chess-engine/package.json packages/chess-engine/package.json
COPY packages/game-domain/package.json packages/game-domain/package.json
COPY packages/database/package.json packages/database/package.json
RUN corepack pnpm install --frozen-lockfile --filter @chesslab/web...

FROM deps AS builder
COPY apps/web apps/web
COPY packages/chess-core packages/chess-core
COPY packages/chess-engine packages/chess-engine
RUN corepack pnpm --filter @chesslab/web build

# `vite.config.ts` only configures a dev-server proxy (`server.proxy`),
# which Vite applies exclusively to `vite dev`. It has no effect on the
# static assets produced by `vite build`, so the runtime image below must
# proxy `/api` itself (nginx, mirroring what the dev server does).
FROM nginx:alpine AS runtime
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
COPY infrastructure/docker/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
