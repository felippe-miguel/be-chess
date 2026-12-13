# ChessLab (be-chess)

Plataforma de xadrez com foco em **análise de partidas, aprendizado e evolução do jogador**.

> **Analyze. Understand. Improve.**

## Status

✅ **Milestone 4 entregue** — além do jogo totalmente jogável no front-end
("hot-seat" e **contra o computador**, com Stockfish em WASM e nível de
dificuldade selecionável) e das partidas **persistidas no PostgreSQL** (a
partida em andamento é retomada ao recarregar a página, e há uma tela de
histórico), agora existe **relógio de xadrez** com bullet 1+0, blitz 3+2 e
rápida 10+0. Ainda não há análise de partidas nem classificação de lances —
isso é a Fase 3.

O tabuleiro **continua jogável com a API desligada**; nesse caso o rodapé
mostra "Sem salvar (offline)" e o jogo segue funcionando (ADR-004). A exceção
é a partida **com relógio**: o servidor é a autoridade sobre o tempo
(ADR-017), então ela exige a API no ar.

O estado detalhado de cada feature, o que está pendente e os próximos passos
estão em [`PLAN.md`](./PLAN.md). A visão completa e o escopo funcional estão em
[`review.md`](./review.md).

## Objetivo

Alternativa independente ao Game Review do Chess.com: análise automática de partidas
via engine (Stockfish), classificação individual de cada jogada e explicações
compreensíveis sobre erros e oportunidades perdidas — sem limite de análises.

## Stack pretendida

TypeScript · pnpm Workspaces · React + Vite · Fastify · PostgreSQL + Drizzle ORM ·
Stockfish (UCI) · chess.js · pg-boss · Vitest · Playwright · Docker Compose

## Roadmap

| Fase                      | Objetivo                                                     |
| ------------------------- | ------------------------------------------------------------ |
| 1 — Foundation            | Estrutura técnica: monorepo, web, api, banco, Docker Compose |
| 2 — Chess Core e partidas | Jogar, persistir e navegar partidas; import/export PGN       |
| 3 — Stockfish e análise   | Worker de análise, UCI, Centipawn Loss                       |
| 4 — Classificação e Coach | Classificar jogadas e gerar explicações                      |
| 5 — Player Analytics      | Dashboard e evolução do jogador                              |
| 6 — Expansão              | Puzzles, aberturas, integrações, multiplayer                 |

## Como executar

### Pré-requisitos

- Node.js >= 22 (recomendado: Node 24, versão usada em desenvolvimento — veja
  [`.nvmrc`](./.nvmrc)).
- pnpm não é instalado manualmente: ele vem do **corepack**, já incluso no
  Node, e a versão exata está fixada em `packageManager` no `package.json`
  raiz.

  No Windows, `corepack enable` pode falhar com `EPERM` quando não consegue
  escrever no diretório global de shims. Se isso acontecer, não é
  necessário resolver o `EPERM`: todos os comandos abaixo funcionam
  igualmente rodando `corepack pnpm <args>` em vez de `pnpm <args>`.

### Desenvolvimento local (caminho recomendado)

```bash
corepack pnpm install
corepack pnpm dev
```

`pnpm dev` sobe a API e o front-end em paralelo:

- Web: http://localhost:5173
- API: http://localhost:3100/api/v1/health

### Rodar só o jogo

O tabuleiro é totalmente jogável com a API desligada (ela só é usada para um
indicativo de "API: conectada/offline" no rodapé). Para rodar apenas o
front-end:

```bash
corepack pnpm --filter @chesslab/web dev
```

### Scripts

| Script                              | O que faz                                       |
| ----------------------------------- | ----------------------------------------------- |
| `pnpm dev`                          | API + web em paralelo (modo desenvolvimento)    |
| `pnpm test`                         | Roda a suíte de testes (Vitest) do monorepo     |
| `pnpm typecheck`                    | `tsc --noEmit` em todo o projeto                |
| `pnpm lint`                         | ESLint em todo o projeto                        |
| `pnpm format` / `pnpm format:check` | Prettier (escreve / só verifica)                |
| `pnpm --filter @chesslab/web build` | Build de produção do front-end (Vite)           |
| `pnpm db:generate`                  | Gera migration a partir do schema Drizzle       |
| `pnpm db:migrate`                   | Aplica as migrations no banco de `DATABASE_URL` |
| `pnpm e2e`                          | Suíte e2e (Playwright, Chromium)                |
| `pnpm e2e:ui`                       | Suíte e2e com o Playwright UI mode              |

### Docker

```bash
docker compose up --build
```

O `docker-compose.yml` é só a **base**: ela não publica porta nem fala com
proxy. Quem acrescenta isso é um overlay, e são dois:

| Arquivo                       | Deploy               | O que acrescenta                                     |
| ----------------------------- | -------------------- | ---------------------------------------------------- |
| `docker-compose.override.yml` | desenvolvimento aqui | as três portas no host, volume nomeado               |
| `compose.homelab.yml`         | servidor ASUS K45A   | Traefik por labels, bind mount, zero porta publicada |

O do desktop se chama `override` porque o Compose carrega
`docker-compose.yml` + `docker-compose.override.yml` **automaticamente** — o
comando acima continua funcionando sem `-f` e sem `.env`. Quem precisa se
declarar é o servidor, pelo `COMPOSE_FILE` do `.env` dele.

As portas ficam nos overlays, e não na base, por um motivo não óbvio: o Compose
**não permite remover** uma porta por override — a lista de `ports` é
combinada, nunca substituída. Se a base publicasse porta, o servidor herdaria
e furaria o firewall dele.

- Web: http://localhost:8080
- API: http://localhost:3100 (porta do host configurável via `API_PORT`)
- Postgres: localhost:5433 (porta do host configurável via `POSTGRES_PORT`;
  o default é 5433, e não 5432, porque a 5432 costuma estar ocupada por um
  Postgres local na máquina de desenvolvimento)

O Docker Compose sobe os três serviços (`api`, `web` e `postgres`)
exatamente como eles rodariam em produção: o `web` é servido por nginx, que
também faz proxy de `/api/` para o container da `api` (o proxy de
desenvolvimento do Vite só existe em `vite dev`, não no build estático), e a
`api` só inicia depois que o `postgres` está saudável. Isso serve para
validar a topologia containerizada; no dia a dia, `pnpm dev` é o ciclo de
desenvolvimento mais rápido.

Para `pnpm dev` local (fora do Docker), o default de `DATABASE_URL` em
`apps/api/src/config.ts` já aponta para a porta que o compose expõe no host
(5433), então não é preciso configurar nada para subir a API contra o
Postgres do `docker compose up`.

### Persistência: subir o banco antes de jogar

As partidas são salvas no PostgreSQL. Para ter persistência no ciclo de
desenvolvimento, suba só o banco pelo compose e aplique as migrations uma vez:

```bash
docker compose up -d postgres
DATABASE_URL='postgresql://chesslab:chesslab@localhost:5433/chesslab'   corepack pnpm --filter @chesslab/database exec drizzle-kit migrate
corepack pnpm dev
```

> Com o `pnpm` no PATH, os dois últimos viram simplesmente `pnpm db:migrate` e
> `pnpm dev`. O comando acima está expandido porque o corpo do script
> `db:migrate` chama `pnpm`, que não existe quando só o shim do corepack está
> disponível (o `EPERM` do Windows descrito nos pré-requisitos).

Para rodar também a suíte de contrato do repositório contra um Postgres real
(ela é pulada por default — ADR-014), crie um banco de teste e aponte
`DATABASE_TEST_URL` para ele:

```bash
docker exec be-chess-postgres-1 psql -U chesslab -d postgres -c 'create database chesslab_test;'
DATABASE_URL='postgresql://chesslab:chesslab@localhost:5433/chesslab_test'   corepack pnpm --filter @chesslab/database exec drizzle-kit migrate
DATABASE_TEST_URL='postgresql://chesslab:chesslab@localhost:5433/chesslab_test' corepack pnpm test
```

Sem o banco rodando, a API responde erro nas rotas de partida e o front-end
cai no modo offline — o jogo continua jogável, mas nada é salvo.

### Como jogar

- **Mover peças**: arrastar e soltar, ou clicar na peça e depois na casa de
  destino (ambos usam a mesma validação de lances legais).
- **Promoção de peão**: ao mover um peão para a última fileira, um diálogo
  pede a escolha da peça (dama, cavalo, bispo ou torre).
- **Desfazer** o último lance e **novo jogo** (reinicia o tabuleiro).
- **Girar o tabuleiro** para trocar a orientação de visualização.
- **Navegar pelo histórico**: pelos botões de navegação, clicando em um
  lance na lista de histórico, ou pelas setas do teclado (`←`/`→` para
  lance anterior/seguinte, `Home`/`↑` para o início, `End`/`↓` para o lance
  atual).
- **PGN**: exportar a partida atual como PGN (com botão de copiar) e
  importar um PGN para carregar uma partida.
- **Contra o computador**: escolher o modo "vs computador", o lado (brancas,
  pretas ou aleatório) e o nível, em dez degraus — de "Muito fácil (iniciante
  absoluto)" até a força máxima do motor. A engine roda em WASM no próprio
  navegador, sem backend.

  Os dois degraus mais fracos não existem em `UCI_Elo`: o Stockfish moderno
  não aceita rating abaixo de ~1320, então eles limitam a **profundidade de
  busca** (ADR-016), o que reproduz o erro típico de iniciante — ver a
  captura imediata e não ver a resposta. Os Elos desses dois são aproximações
  não calibradas.

- **Relógio**: no painel de setup, escolher o controle de tempo — "sem
  relógio" (padrão), bullet 1+0, blitz 3+2 ou rápida 10+0. Os dois relógios
  aparecem ao lado do tabuleiro, com destaque em quem está correndo, e o
  incremento é somado a quem acabou de jogar.

  O relógio **só começa a contar no primeiro lance** — montar o tabuleiro não
  consome o tempo das brancas. Quem é a autoridade sobre o tempo é o servidor
  (ADR-017): a tela interpola localmente só para exibir e, quando o relógio
  zera, pede ao servidor o encerramento, que ele confirma pela própria conta.
  Por isso partida cronometrada **exige a API no ar** — sem ela, o tabuleiro
  não aceita lances novos até a sincronização voltar.

- **Partida salva automaticamente**: cada lance é sincronizado com a API. O
  rodapé mostra "Partida salva" / "Salvando..." / "Sem salvar (offline)".
  Recarregar a página retoma a partida no mesmo ponto, com modo, lado e
  nível restaurados.
- **Partidas salvas**: o botão no rodapé abre `#/partidas`, com o histórico
  (data, oponente, resultado), e permite reabrir uma partida, copiar o PGN
  dela ou excluí-la — inclusive a partida em andamento, com confirmação na
  própria linha. Excluir a partida em andamento devolve o tabuleiro a uma
  partida nova. A navegação é por hash, sem dependência de router (ADR-015).
- **Review da partida**: o botão "Analisar partida" avalia a partida inteira
  com o Stockfish em força máxima, em profundidade fixa, e mostra o gráfico de
  avaliação (vantagem das brancas para cima), a perda média em centipeões de
  cada lado, quantos lances coincidiram com o melhor da engine e os três
  piores lances — clicar em qualquer um deles navega até aquele ply.

  A análise roda **no próprio navegador** e não é salva (ADR-018): recarregar a
  página ou jogar um lance novo descarta o resultado, e reanalisar leva alguns
  segundos. Passar isso para um worker no servidor é a M6.

- **Preferências** de modo, lado e nível ficam gravadas no navegador e valem
  para a próxima partida.

## Estrutura do projeto

```
be-chess/
├── apps/
│   ├── api/                  # Fastify 5, /api/v1 (health + partidas), roda via tsx
│   │   ├── src/
│   │   │   ├── app.ts
│   │   │   ├── config.ts
│   │   │   ├── server.ts
│   │   │   └── routes/
│   │   └── package.json
│   └── web/                  # Vite 6 + React 19, tabuleiro jogável
│       ├── public/engine/    # Stockfish 19 lite (WASM), copiado no build
│       ├── src/
│       │   ├── App.tsx
│       │   ├── main.tsx
│       │   ├── styles.css
│       │   └── features/
│       │       ├── engine/   # useEngine, useEngineOpponent
│       │       ├── game/     # BoardPanel, GameControls, MoveList, PgnPanel, etc.
│       │       └── review/   # Avaliacao, CPL e grafico (puros) + painel de review
│       └── package.json
├── packages/
│   ├── chess-core/           # Regras de xadrez (wrapper de chess.js), consumido como TS puro
│   │   └── src/
│   ├── chess-engine/         # Contrato ChessEngine, parser UCI, níveis, adaptador WASM
│   │   └── src/
│   ├── game-domain/          # Entidades e transições de partida (puro, sem banco nem HTTP)
│   │   └── src/
│   └── database/             # Schema Drizzle, cliente e repositórios (único lugar com SQL)
│       └── src/
├── infrastructure/
│   ├── docker/                # Dockerfiles da api e do web, nginx.conf
│   └── migrations/            # Migrations SQL geradas pelo drizzle-kit
├── docker-compose.yml
├── pnpm-workspace.yaml
└── review.md                  # Visão do projeto e arquitetura
```

## Documentação

- [`PLAN.md`](./PLAN.md) — plano de execução: o que está feito, pendente e os próximos passos
- [`review.md`](./review.md) — visão do projeto e escopo funcional
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — decisões técnicas (ADRs) e seus trade-offs
- [`CLAUDE.md`](./CLAUDE.md) — como trabalhar neste repositório

---

## Deploy no homelab

Há uma instância rodando 24/7 no servidor doméstico (ASUS K45A), em
`/mnt/storage/docker/bechess/`, atrás do Traefik. É um deploy de **vitrine**:
o desenvolvimento continua aqui no desktop.

| URL                          | De onde funciona                                    |
| ---------------------------- | --------------------------------------------------- |
| `http://chess.home.arpa`     | de onde o nome resolve (hoje, o `hosts` do desktop) |
| `http://192.168.31.105:8081` | qualquer aparelho da LAN, inclusive celular         |

A porta é 8081 e não 8080 porque no servidor a 8080 já é do dashboard do
Traefik.

```
/mnt/storage/docker/bechess/
├── app/      este repositório (git clone, deploy key SOMENTE LEITURA)
│   └── .env  COMPOSE_FILE + senha do Postgres, fora do git
├── pgdata/   datadir do Postgres (excluído do backup; ver abaixo)
└── dump/     pg_dumpall — o que de fato vai para o backup
```

### Atualizar o servidor

As imagens são **construídas no próprio servidor**, a partir deste repositório —
não há registry no caminho. Edite aqui, `git push`, e lá:

```bash
ssh homelab 'bash /mnt/storage/docker/bechess/app/scripts/atualizar-no-homelab.sh'
```

O script faz, parando no primeiro erro: `git pull --ff-only` → valida o compose
combinado → `pg_dumpall` de segurança → `docker compose build` → sobe o banco,
aplica as migrations, sobe o resto → confere o health da API, o site pelo
Traefik e que nenhuma porta vazou para a LAN.

**Não constrói se o `git pull` não trouxe nada** (use `--forcar` para forçar):
num i7-3610QM de 2012 com o turbo desligado, o build do Vite mais o `pnpm
install` custam minutos de CPU a 100%. O script reporta o tempo e a temperatura
do pacote antes e depois.

As migrations rodam **dentro da rede do compose**, por
`docker compose run --rm api ... drizzle-kit migrate`, porque no servidor o
Postgres não tem porta publicada no host. Para isso funcionar, a
`api.Dockerfile` copia `infrastructure/migrations` para dentro da imagem — sem
isso o `drizzle-kit` não acha migration nenhuma e termina com sucesso sem
aplicar nada.

### Backup

Quem cuida é o `restic-backup.sh` do repo `homelab`. O datadir do Postgres está
nos excludes de propósito (Postgres no ar não se copia a quente); o que entra no
backup é o `pg_dumpall` em `dump/bechess.sql.gz`, feito com os containers no ar.
