# ChessLab (be-chess)

Plataforma de xadrez com foco em **análise de partidas, aprendizado e evolução do jogador**.

> **Analyze. Understand. Improve.**

## Status

✅ **Review com classificação de lances entregue.** O jogo é totalmente jogável
no front-end ("hot-seat" e **contra o computador**, com Stockfish em WASM e
nível de dificuldade selecionável), as partidas de quem tem **conta** são
**persistidas no PostgreSQL** (a partida em andamento é retomada ao recarregar a
página, e há uma tela de histórico) e existe **relógio de xadrez** com bullet 1+0, blitz 3+2 e
rápida 10+0.

A **análise de partidas** roda no próprio navegador: gráfico de avaliação
navegável, Centipawn Loss e precisão por lado. Cada lance recebe um rótulo —
_Melhor lance_, _Excelente_, _Bom_, _Teoria_, _Forçado_, _Imprecisão_, _Erro_,
_Chance perdida_ ou _Erro grave_ — com selo no tabuleiro e seta do melhor lance.
Aberturas conhecidas aparecem pelo nome e pelo código ECO. Nos lances ruins, uma
frase explica o motivo quando ele é concreto: mate, peça sem defesa, garfo ou
material perdido.

Ainda não existem: explicações de erro posicional e dashboard do jogador.

O tabuleiro **continua jogável sem conta ou com a API desligada**; nesses casos
nada é salvo (ADR-004, ADR-039). Relógio também não há: o servidor é a
autoridade sobre o tempo (ADR-017).

O estado detalhado de cada feature, o que está pendente e os próximos passos
estão em [`PLAN.md`](./PLAN.md). A visão completa e o escopo funcional estão em
[`review.md`](./review.md).

## Objetivo

Alternativa independente ao Game Review do Chess.com: análise automática de partidas
via engine (Stockfish), classificação individual de cada jogada e explicações
compreensíveis sobre erros e oportunidades perdidas — sem limite de análises.

## Stack pretendida

TypeScript · pnpm Workspaces · React + Vite · Fastify · PostgreSQL + Drizzle ORM ·
Stockfish (UCI) · chess.js · Vitest · Docker Compose

`pg-boss` entra com o worker de análise (Fase 3, M6). Não há Playwright: teste
de interação com a tela é verificação manual, por decisão (ver `PLAN.md` §3).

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
| `pnpm --filter @chesslab/api build` | Bundle de produção da API (esbuild)             |
| `pnpm db:generate`                  | Gera migration a partir do schema Drizzle       |
| `pnpm db:migrate`                   | Aplica as migrations no banco de `DATABASE_URL` |

Fora da tabela porque **não roda no build nem no ciclo de dev**:

```bash
node apps/web/scripts/generate-openings.mjs
```

Atualiza a base de aberturas (`apps/web/public/openings.json`) a partir do
dataset CC0 do Lichess. O arquivo gerado é versionado no repositório, então só
vale a pena rodar quando o dataset mudar — ver ADR-024.

### Docker

```bash
docker compose up --build
```

O `docker-compose.yml` é só a **base**: ela não publica porta nem fala com
proxy. Quem acrescenta as três portas no host e o volume nomeado é o
`docker-compose.override.yml`, carregado pelo Compose **automaticamente** — o
comando acima funciona sem `-f` e sem `.env`.

As portas ficam no overlay, e não na base, por um motivo não óbvio: o Compose
**não permite remover** uma porta por override — a lista de `ports` é
combinada, nunca substituída. Mantendo a base sem portas, um deploy que não
queira expor nada no host pode usar só ela.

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

A imagem da `api` não roda TypeScript: o build gera um bundle com esbuild
(`dist/server.mjs`) e o runtime carrega só ele e as migrations, sem pnpm, sem
`node_modules` e sem o toolchain do TypeScript (ADR-023). Em desenvolvimento
nada disso aparece — `pnpm dev` continua rodando a fonte TS via `tsx`.

Como `drizzle-kit` não existe dentro da imagem, aplicar as migrations no
container é:

```bash
docker compose run --rm api node dist/migrate.mjs
```

Gerar uma migration continua sendo `pnpm db:generate` na máquina de
desenvolvimento — a imagem só aplica o que já está versionado.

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
- **Nova partida**: a aba "Novo jogo" configura a próxima; a atual só é
  substituída no botão "Começar partida".
- **Girar o tabuleiro** e **ligar/desligar o som**: ícones ao lado do
  tabuleiro, em qualquer aba.
- **Desfazer** o último lance, se a partida permitir ("Permitir desfazer").
- **Desistir**, com confirmação. Contra o computador desiste o humano; com dois
  jogadores, quem tem a vez.
- **Review durante a partida**: desligado por padrão. A aba "Review", a barra
  de vantagem e os selos só aparecem quando a partida termina, ou desde o
  início com "Liberar review durante a partida". PGN importado sempre libera.
- **Navegar pelo histórico**: pelos botões de navegação, clicando em um
  lance na lista de histórico, ou pelas setas do teclado (`←`/`→` para
  lance anterior/seguinte, `Home`/`↑` para o início, `End`/`↓` para o lance
  atual).
- **PGN**: exportar a partida atual como PGN (com botão de copiar, data,
  jogadores, resultado e o relógio de cada lance) e
  importar um PGN, que é salvo como partida nova, com os nomes dos jogadores e o
  resultado do cabeçalho.
- **Contra o computador**: escolher o modo "vs computador", o lado (brancas,
  pretas ou aleatório) e o nível, em dez degraus — de "Muito fácil (iniciante
  absoluto)" até a força máxima do motor. A engine roda em WASM no próprio
  navegador, sem backend.

  Os dois degraus mais fracos não existem em `UCI_Elo`: o Stockfish moderno
  não aceita rating abaixo de ~1320, então eles limitam a **profundidade de
  busca** (ADR-016), o que reproduz o erro típico de iniciante — ver a
  captura imediata e não ver a resposta. Os Elos desses dois são aproximações
  não calibradas.

- **Relógio**: na aba "Novo jogo", escolher o controle de tempo — "sem
  relógio" (padrão), bullet 1+0, blitz 3+2 ou rápida 10+0. Os dois relógios
  aparecem acima e abaixo do tabuleiro, com destaque em quem está correndo, e o
  incremento é somado a quem acabou de jogar.

  O relógio **só começa a contar no primeiro lance** — montar o tabuleiro não
  consome o tempo das brancas. Quem é a autoridade sobre o tempo é o servidor
  (ADR-017): a tela interpola localmente só para exibir e, quando o relógio
  zera, pede ao servidor o encerramento, que ele confirma pela própria conta.
  Por isso partida cronometrada **exige a API no ar** — sem ela, o tabuleiro
  não aceita lances novos até a sincronização voltar.

- **Conta**: "Entrar para salvar", no rodapé, abre `#/conta` para entrar ou
  criar uma conta com e-mail e senha (ADR-039). Criar a conta leva junto as
  partidas que este navegador salvou antes de as contas existirem.
- **Partida salva automaticamente**: com a conta aberta, cada lance é
  sincronizado com a API. O rodapé mostra "Partida salva" / "Salvando..." / "Sem salvar (offline)".
  Recarregar a página retoma a partida no mesmo ponto, com modo, lado e
  nível restaurados.
- **Partidas salvas**: o botão no rodapé abre `#/partidas`, com o histórico
  (data, oponente, resultado), e permite reabrir uma partida, copiar o PGN
  dela ou excluí-la — inclusive a partida em andamento, com confirmação na
  própria linha. Excluir a partida em andamento devolve o tabuleiro a uma
  partida nova. A navegação é por hash, sem dependência de router (ADR-015).
- **Review da partida**: o botão "Analisar partida" avalia a partida inteira
  com o Stockfish em força máxima, em profundidade fixa, e mostra o gráfico de
  avaliação (chance de vitória das brancas, com os lances decisivos marcados), a perda média em centipeões de
  cada lado, quantos lances coincidiram com o melhor da engine e os
  momentos-chave — clicar em um deles navega até aquele ply. Cada lance ganha
  uma explicação do coach: táticas, o que muda na posição e o contraste com o
  melhor lance.

  A análise roda **no próprio navegador** e, numa partida salva na sua conta, é
  gravada junto com ela (ADR-044): dar F5 ou reabrir pelo histórico não refaz
  o que já foi avaliado. Analisar no servidor é a M6.

- **Perfil**: números, gráficos de resultado e de precisão e as últimas
  partidas. No histórico, cada partida mostra a origem (Chess.com, Lichess) e,
  se analisada, a precisão das brancas e das pretas. O perfil também soma os
  seus lances por classificação e os erros por partida (partida analisada antes
  disso entra ao ser reaberta).

- **Linha alternativa**: na aba de review, volte a um lance (ou abra uma
  partida encerrada) e jogue outra coisa no tabuleiro, ou use o ▶ de um dos
  melhores lances. A avaliação segue a nova linha, as setas do teclado andam
  dentro dela e "Voltar a partida" a descarta. A linha não é salva.
- **Preferências** de modo, lado, nível, review e desfazer ficam gravadas no navegador e valem
  para a próxima partida.

## Estrutura do projeto

```
be-chess/
├── apps/
│   ├── api/                  # Fastify 5, /api/v1 (health + partidas); bundle esbuild em producao
│   │   ├── src/
│   │   │   ├── app.ts
│   │   │   ├── config.ts
│   │   │   ├── server.ts
│   │   │   └── routes/
│   │   └── package.json
│   └── web/                  # Vite 6 + React 19, tabuleiro jogável
│       ├── public/            # openings.json (versionado) + engine/ (WASM, copiado no build)
│       ├── src/
│       │   ├── App.tsx
│       │   ├── main.tsx
│       │   ├── styles.css
│       │   └── features/
│       │       ├── engine/   # useEngine, useEngineOpponent
│       │       ├── game/     # BoardPanel, GameControls, MoveList, PgnPanel, etc.
│       │       └── review/   # Avaliacao, CPL, classificacao e aberturas (puros) + painel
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
└── review.md                  # Visão do produto e escopo funcional
```

## Documentação

- [`PLAN.md`](./PLAN.md) — plano de execução: o que está feito, pendente e os próximos passos
- [`review.md`](./review.md) — visão do projeto e escopo funcional
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — decisões técnicas (ADRs) e seus trade-offs
- [`CLAUDE.md`](./CLAUDE.md) — como trabalhar neste repositório
