# ChessLab — Plano de Execução

**Atualizado em:** 2026-12-20
**Estado atual:** M1–M5 concluídas; M7 (classificação de lances) com as fatias A e C entregues e verificadas e a fatia B começada — MultiPV 3 e a lista dos melhores lances da posição já estão na tela, faltam `Great` e `Brilliant`. A M6 está adiada a pedido.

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

**Legenda:** `[x]` feito e verificado · `[ ]` pendente

---

# 1. Panorama

| #      | Milestone                   | Fase do `review.md` | Status                 |
| ------ | --------------------------- | ------------------- | ---------------------- |
| **M1** | Jogo hot-seat no navegador  | 1 + parte da 2      | ✅ concluída           |
| **M2** | Partida contra o computador | 6 (antecipada)      | ✅ concluída           |
| **M3** | Persistência de partidas    | 2                   | ✅ concluída           |
| **M4** | Relógio de xadrez           | 2                   | ✅ concluída           |
| **M5** | Review no navegador         | 3                   | ✅ concluída           |
| **M6** | Análise no servidor         | 3                   | ⬜ adiada              |
| **M7** | Classificação de lances     | 4                   | 🔶 A e C ✅, B parcial |
| **M8** | Chess Coach (explicações)   | 4                   | ⬜ pendente            |
| **M9** | Player Analytics            | 5                   | ⬜ pendente            |

**Pacotes:** de oito previstos no `review.md`, **quatro existem** —
`chess-core`, `chess-engine`, `game-domain` e `database`. Os demais
(`game-review`, `move-classification`, `chess-coach`, `shared`) nascem junto com
o código que os justifica (ADR-007).

**Sinal de saúde atual:** `pnpm test` → 29 arquivos / 506 testes passando, mais
19 pulados (a suíte de contrato do repositório Drizzle, que só roda com
`DATABASE_TEST_URL` definida — ADR-014). `pnpm typecheck`, `pnpm lint`,
`pnpm format:check` e `pnpm --filter @chesslab/web build` fazem parte do ciclo.

---

# 2. O que já está feito

Mapa para localizar a origem de cada parte. **O detalhe está no código e no
`git log`** — não leia esta seção para "pegar contexto", ela não descreve o
estado atual, só de onde as coisas vieram.

| Milestone                           | ADRs             | Onde o contrato vive hoje                                                             |
| ----------------------------------- | ---------------- | ------------------------------------------------------------------------------------- |
| **M1** Fundação e jogo hot-seat     | 001–004, 008–010 | `packages/chess-core/src/`, `apps/web/src/features/game/`                             |
| **M2** Partida contra o computador  | 005, 006, 016    | `packages/chess-engine/src/`                                                          |
| **M3** Persistência de partidas     | 011–015          | `packages/database/src/schema.ts`, `apps/api/src/routes/games.ts`, `game-domain/src/` |
| **M4** Relógio de xadrez            | 017              | `packages/game-domain/src/clock.ts`, `apps/web/src/features/game/clockDisplay.ts`     |
| **M5** Review no navegador          | 018, 019         | `apps/web/src/features/review/`                                                       |
| **M7** Classificação (fatias A e C) | 020–022, 024     | `apps/web/src/features/review/classification.ts`, `openingBook.ts`                    |

**Lição que vale guardar.** A suíte de contrato contra um Postgres real
(ADR-014, via `DATABASE_TEST_URL`) pagou-se na primeira execução: o
`DrizzleQueryError` do Drizzle 0.45 envolve o erro do driver, então o SQLSTATE
`23505` fica em `cause` e a detecção de `ply_conflict` nunca disparava em
produção — o dublê em memória não tinha como revelar isso. A segunda lição veio
na M7 fatia C: `response.ok` não detecta asset estático ausente atrás do
`try_files` do nginx, e engolir o erro de carregamento transformou isso num
sintoma mudo (ADR-024).

---

# 3. Pendências conhecidas e dívidas

Itens pequenos, já identificados, que não formam milestone própria. Resolver
quando a milestone vizinha tocar o mesmo código.

| Item                                                                                                                                                                                        | Onde                                            | Quando resolver                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------ |
| `try_files $uri $uri/ /index.html` faz asset estático ausente voltar como `index.html` com status 200, então `response.ok` não detecta o problema (mordeu na M7 fatia C)                    | `infrastructure/docker/nginx.conf`              | quando outro asset for buscado com `fetch`       |
| Proxy `/api` do `vite.config.ts` vale só em `vite dev`                                                                                                                                      | ADR-010                                         | antes de deploy remoto                           |
| Nenhum teste de renderização nem e2e, e **não haverá** por nossa mão: teste de interação com a tela é verificação manual do Felippe, não trabalho de agente                                 | ADR-008                                         | não se aplica (decidido na M4)                   |
| `x-player-id` identifica mas não autentica: um cliente pode enviar o id de outro e ler as partidas dele                                                                                     | ADR-011                                         | junto com autenticação (Fase 6)                  |
| Elo dos degraus `novice` e `easy` é aproximação **não calibrada** — nenhuma partida de teste mediu rating real                                                                              | `packages/chess-engine/src/strength.ts`         | quando houver partidas suficientes para calibrar |
| Partida cronometrada não joga offline: sem API não há relógio autoritativo, e o tabuleiro trava até a sincronização voltar (ADR-017)                                                        | `apps/web/src/features/game/clockDisplay.ts`    | se incomodar no uso real                         |
| Bandeira caída com material insuficiente para dar mate deveria ser empate, não derrota — hoje é sempre derrota de quem caiu                                                                 | `packages/game-domain/src/game.ts`              | quando alguém reclamar                           |
| Partida contra a engine: se a bandeira do Stockfish cai, ninguém reivindica o fim (ADR-017)                                                                                                 | ADR-017                                         | Fase 6 (multiplayer)                             |
| TypeScript travado em 6.x porque `typescript-eslint` recusa a 7.x                                                                                                                           | ARCHITECTURE § pendentes                        | revisar quando houver suporte                    |
| Review roda na aba e não é persistido: recarregar a página descarta a análise, e partida longa no celular sofre                                                                             | `apps/web/src/features/review/useGameReview.ts` | M6 (análise no servidor)                         |
| Review usa `MultiPV 1`, então não há segunda nem terceira linha — `Great` e `Brilliant` dependem disso. **Não depende da M6:** `multiPv` já existe em `BestMoveRequest` e no adaptador WASM | `apps/web/src/features/review/useGameReview.ts` | M7, fatia B                                      |

---

# 4. Milestones: passo a passo

A M3 fica aqui com seus passos marcados (é o detalhamento que o §2 resume); as
seguintes são o plano propriamente dito.

## 4.1 a 4.3. M3, M4 e M5 ✅ **concluídas e verificadas**

O passo a passo detalhado sai do plano quando a milestone fecha: a partir daí o
contrato real é o código (§2 aponta onde), e repetir a lista aqui só cria uma
segunda versão para divergir.

| Milestone                  | A decisão que a organizou                                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M3** Persistência        | **ADR-012** — o servidor é a autoridade sobre a legalidade dos lances                                                                                     |
| **M4** Relógio             | **ADR-017** — o servidor é a autoridade sobre o tempo, e a bandeira cai por reivindicação verificada (`POST /games/:id/timeout`), sem timer no servidor   |
| **M5** Review no navegador | **ADR-018** — a M5 e a M6 trocaram de lugar: o review roda na aba, sem persistência, e os módulos puros ficam em `apps/web/src/features/review/` até a M6 |

**O que a M5 deliberadamente não faz**, porque continua valendo como escopo da
M6 e da fatia B: a análise não sobrevive ao F5, não roda em lote nem fora da
aba, e usa `MultiPV 1`.

## 4.4. M6 — Análise no servidor (engine nativa + worker) ⏸ **adiada a pedido**

**Objetivo.** Tirar a análise da aba do usuário: Stockfish nativo, fila e
análise persistida. Só faz sentido depois que a M5 provou o formato do dado.

1. [ ] Mover os módulos puros do review para `packages/game-review` (o código que justifica o pacote passa a existir — ADR-007)
2. [ ] Adaptador nativo via stdio reaproveitando **o mesmo parser UCI** já testado
3. [ ] Stockfish nativo na imagem Docker (`node:24-slim` foi escolhido justamente para evitar musl)
4. [ ] `MultiPV 3` configurável — necessário para `Best`/`Great`/`Brilliant` (ADR-006)
       e também para a camada de **erro deliberado** dos níveis fracos: escolher
       ocasionalmente uma linha pior simula rating baixo de forma mais convincente
       que a profundidade limitada da ADR-016, se esta se mostrar forte demais
5. [ ] Controle e **interrupção** de análise em andamento
6. [ ] `apps/analysis-worker` como processo independente
7. [ ] Fila com `pg-boss` (usa o Postgres já existente, sem Redis)
8. [ ] Tabela `game_analysis` com estados `PENDING` → `PROCESSING` → `COMPLETED` / `FAILED` / `CANCELLED`
9. [ ] Tabela `move_analysis` (avaliação antes/depois, CPL, melhor lance, PV, profundidade) — formato já conhecido pelo uso na M5
10. [ ] Registrar `engine_name`, `engine_version`, `engine_depth`, `engine_config` — reprodutibilidade
11. [ ] `POST /api/v1/games/:id/analyses` enfileira e **retorna imediatamente**; progresso por polling
12. [ ] UI passa a consumir a análise salva, com o review do navegador como fallback offline

## 4.5. M7 — Classificação de lances ⬅ **milestone atual**

Adiantada na frente da M6 a pedido: o review já mede, faltava ler. Dividida em
duas fatias porque `Great` e `Brilliant` precisam de MultiPV e o resto não
(ADR-020).

### Fatia A — CPL e contexto ✅ **concluída e verificada**

Classificação por Centipawn Loss (`Best`, `Excellent`, `Good`, `Inaccuracy`,
`Mistake`, `Blunder`) mais `Missed win` e `Forced`, precisão pela curva de
chance de vitória, e a leitura no tabuleiro: selo na casa de destino e seta do
melhor lance. Código em `apps/web/src/features/review/classification.ts` e
`boardOverlay.ts`; porquês nos **ADR-020, ADR-021 e ADR-022**.

**Limiares a calibrar — único item vivo desta fatia.** `DEFAULT_THRESHOLDS`
(20 / 50 / 100 / 250 cp, decisivo em 500) é o ponto de partida dos sites de
review, não medição deste projeto. São parâmetro justamente para ajustar depois
de olhar partida real.

### Fatia B — MultiPV ⬜ pendente

1. [x] `multiPv: 3` no `bestMove()` do review e as linhas guardadas em
       `PositionAnalysis` (`candidates.ts`), mais a lista dos três melhores lances
       da posição exibida no painel de review, com seta ao clicar — **ADR-025**
2. [ ] `Great` (lance decisivo: só uma linha mantém a vantagem)
3. [ ] `Brilliant` (sacrifício material são, com recurso tático) — heurística, não só CPL
4. [ ] Medir quanto o MultiPV 3 atrasa a análise no WASM; se doer, é argumento para a M6

### Fatia C — `Book` ✅ **concluída e verificada**

Base CC0 do Lichess (`lichess-org/chess-openings`) convertida por
`apps/web/scripts/generate-openings.mjs` em `apps/web/public/openings.json` —
7982 posições, indexadas por **posição** e não por sequência, então transposição
entra de graça. Consulta em `openingBook.ts`, carregamento em
`openingBookSource.ts`. Decisão e limites no **ADR-024**.

Atualizar a base é manual e raro: `node apps/web/scripts/generate-openings.mjs`.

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

**§5.0 — Divisão de trabalho.** Sem subagentes: o planejamento **e** a
implementação ficam na mesma sessão. A regra anterior ("Opus planeja, Sonnet
implementa") foi revertida depois da M4 — o detalhamento e o motivo estão em
[`CLAUDE.md`](./CLAUDE.md). Fatia que parece grande demais é sinal de cortar
escopo, não de delegar.

1. Uma milestone pequena e verificável por vez — nunca o projeto inteiro de uma vez.
2. Pacote novo só quando existir código que o justifique. Sem abstração vazia.
3. `chess-core` não conhece banco, HTTP nem engine. `game-review` não conhece Stockfish. `chess-coach` não executa engine.
4. SQL vive só na camada de persistência.
5. Lógica delicada sai do React e vira módulo puro testável em Node (ADR-008).
6. Toda decisão arquitetural relevante entra no `ARCHITECTURE.md` como ADR, registrando o que foi descartado.
7. Antes de adicionar dependência, justificar. Sem Redis, Kubernetes ou microserviços sem necessidade demonstrada.
8. Ao concluir uma milestone: atualizar o **Status** deste arquivo, marcar os passos e atualizar o `README.md`.
