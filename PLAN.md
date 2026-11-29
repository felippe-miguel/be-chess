# ChessLab — Plano de Execução

**Atualizado em:** 2026-11-27
**Estado atual:** Milestone 3 concluída (jogo hot-seat, partida contra o computador e persistência de partidas)

Este documento é o **mapa de execução**: o que já está pronto, o que está
pendente e qual é o próximo passo, feature por feature.

Os outros documentos têm papéis distintos e não devem ser duplicados aqui:

| Documento                              | Papel                                          |
| -------------------------------------- | ---------------------------------------------- |
| [`review.md`](./review.md)             | Visão do produto, escopo funcional, princípios |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | **Porquê** das decisões técnicas (ADRs)        |
| **`PLAN.md`** (este)                   | **Estado** e **passo a passo** de cada feature |
| [`README.md`](./README.md)             | Como executar e como jogar                     |
| [`CLAUDE.md`](./CLAUDE.md)             | Como trabalhar neste repositório (ver §5.0)    |

**Legenda:** `[x]` feito e verificado · `[~]` parcial · `[ ]` pendente

---

# 1. Panorama

| #      | Milestone                       | Fase do `review.md` | Status       |
| ------ | ------------------------------- | ------------------- | ------------ |
| **M1** | Jogo hot-seat no navegador      | 1 + parte da 2      | ✅ concluída |
| **M2** | Partida contra o computador     | 6 (antecipada)      | ✅ concluída |
| **M3** | Persistência de partidas        | 2                   | ✅ concluída |
| **M4** | Relógio de xadrez               | 2                   | ⬜ pendente  |
| **M5** | Engine nativa + Analysis Worker | 3                   | ⬜ pendente  |
| **M6** | Game Review + Centipawn Loss    | 3                   | ⬜ pendente  |
| **M7** | Classificação de lances         | 4                   | ⬜ pendente  |
| **M8** | Chess Coach (explicações)       | 4                   | ⬜ pendente  |
| **M9** | Player Analytics                | 5                   | ⬜ pendente  |

**Pacotes:** de oito previstos no `review.md`, **quatro existem** —
`chess-core`, `chess-engine`, `game-domain` e `database`. Os demais
(`game-review`, `move-classification`, `chess-coach`, `shared`) nascem junto com
o código que os justifica (ADR-007).

**Sinal de saúde atual:** `pnpm test` → 19 arquivos / 269 testes passando, mais
10 pulados (a suíte de contrato do repositório Drizzle, que só roda com
`DATABASE_TEST_URL` definida — ADR-014). `pnpm typecheck`, `pnpm lint`,
`pnpm format:check` e `pnpm --filter @chesslab/web build` fazem parte do ciclo.

---

# 2. O que já está feito

## 2.1. M1 — Fundação e jogo hot-seat ✅

Commits: `6d6eddb`, `01aa142`, `1dd0097`, `de4da01`, `2a174c8`

### Infraestrutura

- [x] Monorepo com pnpm Workspaces (`apps/*`, `packages/*`)
- [x] TypeScript 6.x, `tsconfig.base.json` + `tsc --noEmit` centralizado na raiz
- [x] Pacotes internos consumidos como fonte TS, sem build step (ADR-001)
- [x] ESLint 10 + Prettier + `.gitattributes` (normalização de EOL)
- [x] Vitest configurado na raiz (`environment: "node"`)
- [x] Docker Compose com `api` + `web` (nginx servindo o build e fazendo proxy de `/api/`)
- [x] Portas de host configuráveis (`API_PORT`, `WEB_PORT`) — ver `.env.example`
- [x] **Serviço PostgreSQL no Compose** — adiado da M1 para a M3 (ADR-003), entregue na M3

### `packages/chess-core`

- [x] Tipos de domínio puros: `Fen`, `Uci`, `San`, `Square`, `Piece`, `MoveInput`, `LegalMove`, `AppliedMove`, `GameStateSnapshot`
- [x] Interfaces `ChessRules` e `ChessGame` (ADR-002)
- [x] Adaptador `ChessJsRules` encapsulando `chess.js` — **nenhum tipo da lib em assinatura pública**
- [x] Normalizações explícitas: lance ilegal retorna `null` (não lança); promoção sem peça retorna `null`; `GameOverReason` discrimina os quatro tipos de empate
- [x] Conversão UCI ↔ `MoveInput` (`uci.ts`)
- [x] `toPgn()` / `loadPgn()`
- [x] Testes: `chess-js-rules.test.ts`, `uci.test.ts`

### `apps/api`

- [x] Fastify 5 com `buildApp()` separado de `listen()` (testável via `inject()`)
- [x] `GET /api/v1/health`
- [x] Configuração validada (`config.ts`), envelope de erro `{ error: { code, message } }`, shutdown gracioso
- [x] Esqueleto deliberado: sem ORM, sem endpoints de partida (ADR-004)

### `apps/web`

- [x] Vite 6 + React 19
- [x] Tabuleiro interativo: drag-and-drop **e** clique-origem/clique-destino, com a mesma validação
- [x] Destaque de destinos legais e do rei em xeque
- [x] Diálogo de promoção (dama / cavalo / bispo / torre)
- [x] Lista de lances agrupada em estilo PGN
- [x] Navegação pelo histórico: botões, clique no lance e teclado (`←` `→` `Home`/`↑` `End`/`↓`)
- [x] Desfazer lance, novo jogo, girar tabuleiro
- [x] Exportar PGN (com copiar) e importar PGN
- [x] Status da partida (xeque, mate, tipo de empate, resultado)
- [x] Indicador de API conectada/offline — **secundário**: o jogo funciona com o backend desligado (ADR-004)
- [x] Lógica delicada extraída para `moveResolution.ts`, puro e testado em Node (ADR-008)
- [x] `ChessGame` mutável em `useRef` + `sync()` para o estado derivado do React (ADR-009)

## 2.2. M2 — Partida contra o computador ✅

Commits: `312f1b1`, `bd0b45f`

### `packages/chess-engine`

- [x] Interface `ChessEngine` agnóstica de implementação — nada de Stockfish/WASM/processo nos tipos
- [x] Vocabulário UCI normalizado: `EngineScore` (`cp` / `mate`), `EngineLine`, `EngineInfo`, `UciOptionSpec`, `EngineIdentity`, `BestMoveRequest`, `BestMoveResult`
- [x] Parser UCI puro e testado (`uci.ts`, 413 linhas de teste) — a parte realmente propensa a erro, escrita **uma vez** para ser compartilhada pelos dois adaptadores
- [x] `EngineScore` preserva o valor cru do ponto de vista de quem tem a vez; a conversão para a perspectiva das brancas (ADR-005) é explícita e fica com o consumidor
- [x] Resolução de força (`strength.ts`): ladder de 8 níveis em Elo, `UCI_LimitStrength` + `UCI_Elo`, complementados por `Skill Level` abaixo do mínimo suportado
- [x] Limites `min`/`max` **lidos da própria engine** na inicialização, nunca hardcoded
- [x] `StrengthLevel.unlimited` como flag explícita, e não `elo: Infinity` — sobrevive ao round-trip de JSON
- [x] Adaptador WASM (`wasm/`): `engine-core.ts` + `transport.ts`, com testes
- [x] Asset do Stockfish 19 lite single-thread copiado para `apps/web/public/engine/` por script de build

### `apps/web`

- [x] `GameSetupPanel`: escolha de modo (hot-seat / vs computador), lado (brancas / pretas / aleatório) e nível
- [x] `gameMode.ts` puro e testado: `resolveHumanColor`, `isHumanColor`, `isEngineTurn`
- [x] `useEngine` (ciclo de vida da engine) e `useEngineOpponent` (turno da engine)
- [x] `random` sorteia a cor **uma vez**, e ela fica fixa pelo resto da partida

## 2.3. M3 — Persistência de partidas ✅

Entregue nesta revisão. Passos marcados em detalhe no §4.1: infra de Postgres,
`packages/database` (schema Drizzle + repositório), `packages/game-domain`
(entidades e transições puras), os endpoints de partida com revalidação de
lance no servidor (ADR-012) e o front-end sincronizando, retomando a partida no
reload e listando o histórico.

**Critério de conclusão atingido:** criar partida → mover peças → recarregar a
página → a partida volta no mesmo ponto, com modo, lado e nível restaurados.

A suíte de contrato contra um Postgres real (ADR-014, via `DATABASE_TEST_URL`)
**pagou-se na primeira execução**: o `DrizzleQueryError` do Drizzle 0.45 envolve
o erro do driver, então o SQLSTATE `23505` fica em `cause` e a detecção de
`ply_conflict` nunca disparava em produção — o dublê em memória não tinha como
revelar isso.

ADRs nascidos aqui: ADR-011 (identidade por UUID local), ADR-012 (servidor é
autoridade sobre legalidade), ADR-013 (partida contra engine é partida normal),
ADR-014 (endpoints testados contra repositório em memória), ADR-015 (navegação
por hash, sem router).

---

# 3. Pendências conhecidas e dívidas

Itens pequenos, já identificados, que não formam milestone própria. Resolver
quando a milestone vizinha tocar o mesmo código.

| Item                                                                                                                                                           | Onde                                    | Quando resolver                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------ |
| README afirmava "`ARCHITECTURE.md` — a ser criado" quando o arquivo já existe                                                                                  | `README.md`                             | corrigido nesta revisão                          |
| README descrevia só a M1 no Status e omitia `chess-engine` na árvore                                                                                           | `README.md`                             | corrigido nesta revisão                          |
| Dockerfiles passaram a copiar `chess-engine`, `game-domain` e `database`, mas o build das imagens **não foi verificado** (Docker Desktop desligado na máquina) | `infrastructure/docker/*`               | próxima vez que o Docker estiver no ar           |
| Migration da M3 conferida linha a linha, mas **não aplicada** num Postgres real pelo mesmo motivo                                                              | `infrastructure/migrations/`            | próxima vez que o Docker estiver no ar           |
| Imagem Docker da API roda TS via `tsx` com devDependencies (~795 MB)                                                                                           | ADR-001 / ADR-010                       | antes de deploy remoto                           |
| Proxy `/api` do `vite.config.ts` vale só em `vite dev`                                                                                                         | ADR-010                                 | antes de deploy remoto                           |
| Nenhum teste de renderização; Playwright ainda não entrou — já existe fluxo multi-tela (jogo + histórico) para justificá-lo                                    | ADR-008                                 | M4                                               |
| `x-player-id` identifica mas não autentica: um cliente pode enviar o id de outro e ler as partidas dele                                                        | ADR-011                                 | junto com autenticação (Fase 6)                  |
| Elo dos degraus `novice` e `easy` é aproximação **não calibrada** — nenhuma partida de teste mediu rating real                                                 | `packages/chess-engine/src/strength.ts` | quando houver partidas suficientes para calibrar |
| Base de aberturas para a classificação `Book` é dependência de dados ainda não escolhida                                                                       | ARCHITECTURE § pendentes                | M7                                               |
| Check de `games.result_reason` só aceita os `GameOverReason` do `chess-core` — fim por tempo exige novo valor e migration                                      | `packages/database/src/schema.ts`       | M4 (relógio)                                     |
| TypeScript travado em 6.x porque `typescript-eslint` recusa a 7.x                                                                                              | ARCHITECTURE § pendentes                | revisar quando houver suporte                    |

---

# 4. Milestones: passo a passo

A M3 fica aqui com seus passos marcados (é o detalhamento que o §2 resume); as
seguintes são o plano propriamente dito.

## 4.1. M3 — Persistência de partidas ✅ **concluída**

**Objetivo.** Criar uma partida, jogá-la, recarregar a página e encontrá-la
intacta; listar partidas anteriores.

**Critério de conclusão.** Criar partida → mover peças → recarregar →
recuperar a partida no mesmo ponto, com o histórico completo.

**Por que agora.** É o que desbloqueia a Fase 3 inteira: sem partida
persistida não há o que analisar assincronamente.

### Passo a passo

1. **Infra de banco** ✅
   - [x] Adicionar serviço `postgres` ao `docker-compose.yml` (volume nomeado, healthcheck)
   - [x] `DATABASE_URL` em `.env.example` e em `apps/api/src/config.ts` (default para `pnpm dev`)
   - [x] Porta do host configurável via `POSTGRES_PORT` (default 5433, pelo mesmo motivo do `API_PORT`)
2. **`packages/database`** ✅
   - [x] Configurar Drizzle ORM + `drizzle-kit`
   - [x] Schema: `players`, `games`, `game_moves`, com enums de domínio como `text` + check
         constraint (não `pgEnum`) e tipo TS vindo de `chess-core` via `$type<...>()`
   - [x] Constraint de unicidade `(game_id, ply)` — a sequência de lances é a fonte de verdade
   - [x] `games.current_fen` é **cache** (ADR-012); `game_moves` continua a fonte de verdade
   - [x] Primeira migration em `infrastructure/migrations/`, com `db:generate` / `db:migrate` na raiz
   - [x] `createDb(connectionString)` / `closeDb(db)` — sem singleton, sem ler `process.env`
   - [x] `GameRepository` como a **única** porta de acesso a SQL, com dublê em
         memória e suíte de contrato compartilhada (ADR-014). Um repositório só,
         e não `GameRepository` + `MoveRepository`: lance e partida mudam na
         mesma transação, separá-los tornaria a transação impossível de expressar
3. **`packages/game-domain`** (novo pacote, ADR-007) ✅
   - [x] `GameRecord`, `MoveRecord`, `GameSeed`, `GameStateFields` e os estados
         (`in_progress` / `finished` / `abandoned`)
   - [x] Usa `chess-core`; **não** conhece HTTP nem banco
   - [x] `rebuildGame` reconstrói a partida a partir da sequência de lances e
         recusa sequência com ply faltando, duplicado ou fora de ordem
   - [x] `prepareGame`, `appendMove`, `truncateMoves`, `deriveState`,
         `exportPgn`, `importPgn` — nenhuma lança exceção: devolvem `DomainResult`
   - [x] 27 testes das transições e de cada código de erro
4. **Endpoints (`apps/api`)** ✅
   - [x] `POST /api/v1/games` — criar partida (oponente, lado, nível, FEN inicial)
   - [x] `GET /api/v1/games` — listar (escopado por `x-player-id`, mais recente primeiro)
   - [x] `GET /api/v1/games/:id` — partida + lances
   - [x] `POST /api/v1/games/:id/moves` — registrar lance, **revalidado no servidor** (ADR-012)
   - [x] `DELETE /api/v1/games/:id/moves?fromPly=N` — truncar (serve ao desfazer do cliente)
   - [x] `DELETE /api/v1/games/:id` — excluir partida (204; 404 para partida de
         outro jogador, que não revela existência). Vale para qualquer status,
         inclusive `in_progress`; os lances saem por cascade da FK
   - [x] `POST /api/v1/games/import` — importar PGN
   - [x] `GET /api/v1/games/:id/pgn` — exportar PGN
   - [x] Identidade por header `x-player-id` (ADR-011) e tabela fechada de
         `DomainErrorCode` → status HTTP
   - [x] 27 testes de integração via `inject()`, contra o dublê em memória (ADR-014)
5. **Frontend** ✅
   - [x] Camada `services/`: cliente da API tipado, `playerId`, storage e
         preferências — todos puros e testados em Node (ADR-008)
   - [x] Rotas por hash: tela de partida e `#/partidas` (ADR-015, sem router)
   - [x] Sincronização serial em cadeia de promessas: lance do humano e resposta
         da engine chegam em rajada e não podem sair fora de ordem
   - [x] `resolveSync` puro decide append / truncate / nada; o 409 `PLY_CONFLICT`
         realinha com o servidor em vez de insistir
   - [x] Retomada no boot: recarregar a página devolve a partida no mesmo ponto,
         com modo, lado e nível restaurados — a engine fica parada enquanto isso.
         A decisão de esperar/retomar/desistir vive em `decideBoot`
         (`bootPersistence.ts`), pura e testada: um `offline` transitório é
         "nada a fazer agora", nunca estado final (era o que fazia a partida
         parar de ser salva com a API no ar)
   - [x] **Jogável offline** quando a API está fora, com aviso no rodapé (ADR-004)
   - [x] Preferências de modo/lado/nível persistidas no navegador
   - [x] Exclusão de partida em `#/partidas`, com confirmação em dois passos na
         própria linha (sem `window.confirm`). Excluir a partida ativa limpa o id
         do storage e remonta o `GameView`, que volta para uma partida nova
6. **Decisões desta milestone** — ✅ tomadas em 2026-11-27, antes da implementação
   - [x] **Identidade do jogador:** UUID gerado no cliente e guardado no `localStorage`,
         com upsert em `players` (ADR-011). Não é autorização — qualquer um pode
         enviar o UUID de outro; revisar junto com a autenticação da Fase 6.
   - [x] **Validação de lances:** o servidor revalida sempre, reconstruindo a
         posição com `chess-core` (ADR-012). `games` guarda o FEN corrente apenas
         como cache; `game_moves` continua a fonte de verdade.
   - [x] **Partida contra o computador:** partida normal em `games`, com
         `opponent_type` + metadado de engine (ADR-013).

## 4.2. M4 — Relógio de xadrez ⬅ **próxima milestone**

**Objetivo.** Controle de tempo real, previsto no `review.md` §2.1 e ainda não iniciado.

1. [ ] Modelo puro de relógio (incremento, queda de bandeira), testável em Node
2. [ ] Controles de tempo: bullet / blitz / rápida / sem relógio
3. [ ] Encerrar partida por tempo, com `result` correto
4. [ ] Persistir `time_control` na partida e `clock_remaining` por lance
5. [ ] UI de relógio para os dois lados, indicando qual está correndo

## 4.3. M5 — Engine nativa + Analysis Worker

**Objetivo.** Rodar Stockfish fora do navegador e consumir análises de uma fila.

1. [ ] Adaptador nativo via stdio reaproveitando **o mesmo parser UCI** já testado
2. [ ] Stockfish nativo na imagem Docker (`node:24-slim` foi escolhido justamente para evitar musl)
3. [ ] `MultiPV 3` configurável — necessário para `Best`/`Great`/`Brilliant` (ADR-006)
       e também para a camada de **erro deliberado** dos níveis fracos: escolher
       ocasionalmente uma linha pior simula rating baixo de forma mais convincente
       que a profundidade limitada da ADR-016, se esta se mostrar forte demais
4. [ ] Controle e **interrupção** de análise em andamento
5. [ ] `apps/analysis-worker` como processo independente
6. [ ] Fila com `pg-boss` (usa o Postgres já existente, sem Redis)
7. [ ] Tabela `game_analysis` com estados `PENDING` → `PROCESSING` → `COMPLETED` / `FAILED` / `CANCELLED`
8. [ ] Registrar `engine_name`, `engine_version`, `engine_depth`, `engine_config` — reprodutibilidade
9. [ ] `POST /api/v1/games/:id/analyses` enfileira e **retorna imediatamente**; progresso por polling

## 4.4. M6 — Game Review + Centipawn Loss

**Objetivo.** Para uma partida salva, obter avaliação e melhor lance de cada ply.

1. [ ] `packages/game-review`: orquestra `chess-core` + `chess-engine`, sem conhecer Stockfish
2. [ ] Analisar **N+1 posições** para N lances, não 2N (ADR-006)
3. [ ] Normalizar toda avaliação persistida para **centipawns do ponto de vista das brancas** (ADR-005)
4. [ ] Cálculo de Centipawn Loss, com testes dedicados
5. [ ] Tratar casos especiais: mate forçado, empate, avaliações extremas, inversão de vantagem, profundidades diferentes
6. [ ] Tabela `move_analysis` (avaliação antes/depois, CPL, melhor lance, PV, profundidade)
7. [ ] Progresso incremental, para a UI acompanhar
8. [ ] UI: gráfico de avaliação e navegação com avaliação por lance

## 4.5. M7 — Classificação de lances

1. [ ] `packages/move-classification` com limiares **configuráveis**, não hardcoded
2. [ ] Camada baseada em CPL: `Best`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`
3. [ ] `Forced` (lance praticamente obrigatório — poucas alternativas legais, ou todas as outras perdem)
4. [ ] `Great` (lance decisivo: só uma linha mantém a vantagem) — usa o MultiPV
5. [ ] `Brilliant` (sacrifício material são, com recurso tático) — heurística, não só CPL
6. [ ] `Book` — **depende de escolher a base de aberturas** (ver §3)
7. [ ] Normalizar para a perspectiva do jogador **apenas aqui**, nunca na persistência (ADR-005)
8. [ ] Testes por categoria, com posições conhecidas
9. [ ] UI: ícone/rótulo por lance e precisão da partida

## 4.6. M8 — Chess Coach

1. [ ] `packages/chess-coach` recebendo **resultados estruturados**, sem executar engine
2. [ ] Detectores táticos: peça pendurada, garfo, cravada, raio X, ataque descoberto, mate curto
3. [ ] Heurísticas estratégicas: centro, desenvolvimento, segurança do rei, estrutura de peões
4. [ ] Explicações determinísticas (sem LLM nesta etapa)
5. [ ] Relatório da partida: momentos-chave, oportunidades perdidas, resumo
6. [ ] UI de relatório
7. [ ] _Opcional, depois:_ LLM apenas para redigir, **jamais** para avaliar — nada de variante ou avaliação inventada

## 4.7. M9 — Player Analytics

1. [ ] Agregações: precisão média, distribuição de classificações, erros mais frequentes
2. [ ] Desempenho por fase do jogo, por cor e por controle de tempo
3. [ ] Dashboard do jogador, histórico de partidas e de análises
4. [ ] Identificação de padrões de erro e recomendações de treinamento

## 4.8. Depois (Fase 6)

Fora de escopo até as milestones acima fecharem: puzzles personalizados,
treinamento de aberturas e finais, integração com Lichess/Chess.com,
autenticação, multiplayer, matchmaking, rating, rankings, torneios.

> Partidas contra o Stockfish e níveis de dificuldade estavam nesta fase no
> `review.md`, mas foram **antecipados na M2** — o adaptador WASM já estava
> pronto e o custo marginal era baixo.

---

# 5. Regras de trabalho

Válidas para qualquer milestone, derivadas do `review.md` §8 e §10:

**§5.0 — Divisão de trabalho.** O planejamento (escopo, contratos, schema,
fronteiras de pacote, ADRs) fica na sessão principal; a implementação braçal
vai para subagentes Sonnet, um por fatia independente. O detalhamento está em
[`CLAUDE.md`](./CLAUDE.md).

1. Uma milestone pequena e verificável por vez — nunca o projeto inteiro de uma vez.
2. Pacote novo só quando existir código que o justifique. Sem abstração vazia.
3. `chess-core` não conhece banco, HTTP nem engine. `game-review` não conhece Stockfish. `chess-coach` não executa engine.
4. SQL vive só na camada de persistência.
5. Lógica delicada sai do React e vira módulo puro testável em Node (ADR-008).
6. Toda decisão arquitetural relevante entra no `ARCHITECTURE.md` como ADR, registrando o que foi descartado.
7. Antes de adicionar dependência, justificar. Sem Redis, Kubernetes ou microserviços sem necessidade demonstrada.
8. Ao concluir uma milestone: atualizar o **Status** deste arquivo, marcar os passos e atualizar o `README.md`.
