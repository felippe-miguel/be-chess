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

O detalhe de **o que** foi escrito está no código e no `git log`; aqui fica só
o mapa, para localizar a origem de cada parte.

| Milestone                             | Commits                                           | O que entrou                                                                                                                                                                                                                       | ADRs             |
| ------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **M1** Fundação e jogo hot-seat ✅    | `6d6eddb` `01aa142` `1dd0097` `de4da01` `2a174c8` | Monorepo pnpm, TS 6.x, ESLint/Prettier/Vitest, Compose `api`+`web`; `chess-core` (tipos puros, `ChessJsRules`, UCI, PGN); API Fastify com `/health`; tabuleiro interativo completo no `web`                                        | 001–004, 008–010 |
| **M2** Partida contra o computador ✅ | `312f1b1` `bd0b45f`                               | `chess-engine` (interface agnóstica, parser UCI puro, ladder de força em Elo, adaptador WASM) + Stockfish 19 lite; setup de modo/lado/nível e turno da engine no `web`                                                             | 005, 006, 016    |
| **M3** Persistência de partidas ✅    | `792242d`                                         | Postgres no Compose; `packages/database` (schema Drizzle + `GameRepository`); `packages/game-domain` (entidades e transições puras); endpoints de partida com revalidação no servidor; sync, retomada no boot e histórico no `web` | 011–015          |

**Critério da M3 atingido:** criar partida → mover peças → recarregar a página →
a partida volta no mesmo ponto, com modo, lado e nível restaurados.

**Lição que vale guardar.** A suíte de contrato contra um Postgres real
(ADR-014, via `DATABASE_TEST_URL`) pagou-se na primeira execução: o
`DrizzleQueryError` do Drizzle 0.45 envolve o erro do driver, então o SQLSTATE
`23505` fica em `cause` e a detecção de `ply_conflict` nunca disparava em
produção — o dublê em memória não tinha como revelar isso.

---

# 3. Pendências conhecidas e dívidas

Itens pequenos, já identificados, que não formam milestone própria. Resolver
quando a milestone vizinha tocar o mesmo código.

**Verificado em 2026-12-02:** `docker compose up --build` sobe os três serviços
com `api` e `postgres` saudáveis; nginx na 8080 serve o build, faz proxy de
`/api/` e entrega o `.wasm` da engine; a migration da M3 está aplicada num
Postgres real e os endpoints de partida respondem. O build do `web` estava
quebrado por `tsconfig.base.json` ausente nas imagens — corrigido nos dois
Dockerfiles (ver ADR-010).

| Item                                                                                                                        | Onde                                    | Quando resolver                                  |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------ |
| Imagem Docker da API roda TS via `tsx` com devDependencies (~795 MB)                                                        | ADR-001 / ADR-010                       | antes de deploy remoto                           |
| Proxy `/api` do `vite.config.ts` vale só em `vite dev`                                                                      | ADR-010                                 | antes de deploy remoto                           |
| Nenhum teste de renderização; Playwright ainda não entrou — já existe fluxo multi-tela (jogo + histórico) para justificá-lo | ADR-008                                 | M4                                               |
| `x-player-id` identifica mas não autentica: um cliente pode enviar o id de outro e ler as partidas dele                     | ADR-011                                 | junto com autenticação (Fase 6)                  |
| Elo dos degraus `novice` e `easy` é aproximação **não calibrada** — nenhuma partida de teste mediu rating real              | `packages/chess-engine/src/strength.ts` | quando houver partidas suficientes para calibrar |
| Base de aberturas para a classificação `Book` é dependência de dados ainda não escolhida                                    | ARCHITECTURE § pendentes                | M7                                               |
| Check de `games.result_reason` só aceita os `GameOverReason` do `chess-core` — fim por tempo exige novo valor e migration   | `packages/database/src/schema.ts`       | M4 (relógio)                                     |
| TypeScript travado em 6.x porque `typescript-eslint` recusa a 7.x                                                           | ARCHITECTURE § pendentes                | revisar quando houver suporte                    |

---

# 4. Milestones: passo a passo

A M3 fica aqui com seus passos marcados (é o detalhamento que o §2 resume); as
seguintes são o plano propriamente dito.

## 4.1. M3 — Persistência de partidas ✅ **concluída**

Resumo, commits e a lição da milestone estão no §2. O passo a passo detalhado
foi removido depois da conclusão: o contrato real vive no schema
(`packages/database/src/schema.ts`), nas rotas (`apps/api/src/routes/games.ts`)
e nas transições (`packages/game-domain/src/game.ts`), que são a fonte de
verdade a partir de agora.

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

Válidas para qualquer milestone, derivadas do `review.md` §8:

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
