# ChessLab — Plano de Execução

**Atualizado em:** 2026-12-24
**Estado atual:** M1–M5, M7, M8, M10 e M11 concluídas. A M9 (Player Analytics)
tem as fatias A e B (qualidade dos lances, ADR-048) e o perfil (ADR-046),
conferidos na tela. A M6 está adiada a pedido, mas a análise do navegador já
é salva (ADR-044). A importação de PGN está completa, e a tela de jogo foi
reorganizada, com desistência (ADR-047).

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

| #       | Milestone                     | Fase do `review.md` | Status       |
| ------- | ----------------------------- | ------------------- | ------------ |
| **M1**  | Jogo hot-seat no navegador    | 1 + parte da 2      | ✅ concluída |
| **M2**  | Partida contra o computador   | 6 (antecipada)      | ✅ concluída |
| **M3**  | Persistência de partidas      | 2                   | ✅ concluída |
| **M4**  | Relógio de xadrez             | 2                   | ✅ concluída |
| **M5**  | Review no navegador           | 3                   | ✅ concluída |
| **M6**  | Análise no servidor           | 3                   | ⬜ adiada    |
| **M7**  | Classificação de lances       | 4                   | ✅ concluída |
| **M8**  | Chess Coach (explicações)     | 4                   | ✅ concluída |
| **M9**  | Player Analytics              | 5                   | 🟡 fatia B   |
| **M10** | Autenticação e contas         | 6 (antecipada)      | ✅ concluída |
| **M11** | Linhas alternativas no review | 3                   | ✅ concluída |

**Pacotes:** de oito previstos no `review.md`, **quatro existem** —
`chess-core`, `chess-engine`, `game-domain` e `database`. Os demais
(`game-review`, `move-classification`, `chess-coach`, `shared`) nascem junto com
o código que os justifica (ADR-007).

**Sinal de saúde atual:** `pnpm test` → 42 arquivos / 736 testes passando, mais
24 pulados (a suíte de contrato do repositório Drizzle, que só roda com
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

| Item                                                                                                                                                                     | Onde                                            | Quando resolver                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------ |
| `try_files $uri $uri/ /index.html` faz asset estático ausente voltar como `index.html` com status 200, então `response.ok` não detecta o problema (mordeu na M7 fatia C) | `infrastructure/docker/nginx.conf`              | quando outro asset for buscado com `fetch`       |
| Proxy `/api` do `vite.config.ts` vale só em `vite dev`                                                                                                                   | ADR-010                                         | antes de deploy remoto                           |
| Nenhum teste de renderização nem e2e, e **não haverá** por nossa mão: teste de interação com a tela é verificação manual do Felippe, não trabalho de agente              | ADR-008                                         | não se aplica (decidido na M4)                   |
| Sem HTTPS a senha trafega aberta na rede (o limite de tentativas já existe, ADR-045)                                                                                     | `apps/api/src/routes/auth.ts`                   | antes de expor fora da rede local                |
| Elo dos degraus `novice` e `easy` é aproximação **não calibrada** — nenhuma partida de teste mediu rating real                                                           | `packages/chess-engine/src/strength.ts`         | quando houver partidas suficientes para calibrar |
| Partida cronometrada não joga offline: sem API não há relógio autoritativo, e o tabuleiro trava até a sincronização voltar (ADR-017)                                     | `apps/web/src/features/game/clockDisplay.ts`    | se incomodar no uso real                         |
| Bandeira caída com material insuficiente para dar mate deveria ser empate, não derrota — hoje é sempre derrota de quem caiu                                              | `packages/game-domain/src/game.ts`              | quando alguém reclamar                           |
| Partida contra a engine: se a bandeira do Stockfish cai, ninguém reivindica o fim (ADR-017)                                                                              | ADR-017                                         | Fase 6 (multiplayer)                             |
| TypeScript travado em 6.x porque `typescript-eslint` recusa a 7.x                                                                                                        | ARCHITECTURE § pendentes                        | revisar quando houver suporte                    |
| Review roda na aba: partida longa no celular sofre (o resultado já é salvo, ADR-044)                                                                                     | `apps/web/src/features/review/useGameReview.ts` | M6 (análise no servidor)                         |

---

# 4. Milestones: passo a passo

Milestones concluídas ficam resumidas; o passo a passo detalhado é só das que
ainda têm pendência ou foram entregues depois da M5.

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

**Antecipado em versão enxuta (ADR-044):** a análise feita no navegador é salva
com a partida e restaurada ao abri-la.

1. [x] Tabela `game_analyses` e `GET`/`PUT /games/:id/analysis`
2. [x] Conferir na tela: analisar, dar F5 e reabrir pelo histórico

## 4.5. M7 — Classificação de lances ✅ **concluída**

Adiantada na frente da M6 a pedido: o review já mede, faltava ler. Dividida em
duas fatias porque `Great` e `Brilliant` precisam de MultiPV e o resto não
(ADR-020).

### Fatia A — CPL e contexto ✅ **concluída e verificada**

Classificação por Centipawn Loss (`Best`, `Excellent`, `Good`, `Inaccuracy`,
`Mistake`, `Blunder`) mais `Missed win` e `Forced`, precisão pela curva de
chance de vitória, e a leitura no tabuleiro: selo na casa de destino e seta do
melhor lance. Código em `apps/web/src/features/review/classification.ts` e
`boardOverlay.ts`; porquês nos **ADR-020, ADR-021 e ADR-022**.

**Limiares calibrados** contra partidas revisadas no chess.com: cortes em chance
de vitória perdida, não mais em centipeão — **ADR-033**. Seguem sendo parâmetro
(`DEFAULT_THRESHOLDS`); os rótulos foram conferidos em uma partida só.

### Fatia B — MultiPV ✅ **concluída**

1. [x] `multiPv: 3` no `bestMove()` do review e as linhas guardadas em
       `PositionAnalysis` (`candidates.ts`), mais a lista dos três melhores lances
       da posição exibida no painel de review, com seta ao clicar — **ADR-025**
2. [x] `Great` (lance decisivo: só uma linha mantém a vantagem) — `playedBest`
       mais o gap entre a primeira e a segunda linha, **ADR-026**
3. [x] `Brilliant` (sacrifício material são) — material entregue medido depois
       da melhor resposta do adversário, em `sacrifice.ts`, **ADR-029**
4. [x] Medir quanto o MultiPV 3 atrasa a análise no WASM — log de tempo por
       posição em `useGameReview.ts` (console do navegador). Testado com
       `ANALYSIS_DEPTH` em 22 (o que o chess.com anuncia usar) e em 17: 2 a
       10s por posição, pesado demais para uma partida inteira. Resolvido depois com 22 + teto de 5s e leitura ao vivo, só na posição da tela; a partida inteira segue em 12 (ADR-030 a ADR-032).
       **O teto real é a profundidade, não o MultiPV** — argumento a favor de
       adiantar a M6 (análise no servidor) se mais profundidade for desejada

### Fatia C — `Book` ✅ **concluída e verificada**

Base CC0 do Lichess (`lichess-org/chess-openings`) convertida por
`apps/web/scripts/generate-openings.mjs` em `apps/web/public/openings.json` —
7982 posições, indexadas por **posição** e não por sequência, então transposição
entra de graça. Consulta em `openingBook.ts`, carregamento em
`openingBookSource.ts`. Decisão e limites no **ADR-024**.

Atualizar a base é manual e raro: `node apps/web/scripts/generate-openings.mjs`.

## 4.6. M8 — Chess Coach ✅ **concluída**

Os itens 5 e 6 do fim da seção são opcionais e não seguram a milestone.

### Fatia A — Uma frase por lance ruim (ADR-036)

1. [x] `coach.ts`, puro, lendo as linhas que o review já calculou: nenhuma busca a mais
2. [x] Mate permitido ou perdido, afogamento, peça sem defesa, garfo, promoção e ganho de material
3. [x] A frase no resumo do lance, no painel de review
4. [x] Conferir na tela, com partidas reais, se as frases ajudam

### Fatia B — Todo lance ganha explicação (ADR-040)

1. [x] Lance bom: material, garfo, mate, peça salva, roque, abertura, teoria e único bom lance
2. [x] Segunda frase: o que o melhor lance fazia, ou o que a segunda opção perdia
3. [x] Conferir na tela, com partidas reais

### Depois, se as fatias anteriores forem úteis no uso real

1. [x] Cravada, raio X, ataque descoberto e peça presa (ADR-041)
2. [x] Heurísticas estratégicas: abertura, segurança do rei, estrutura de peões e finais
3. [x] Momentos-chave da partida, clicáveis, no lugar dos piores lances
4. [x] Conferir na tela, com partidas reais, os itens 1 a 3
5. [ ] `packages/chess-coach`, quando o review também virar pacote (ADR-020)
6. [ ] _Opcional, depois:_ LLM apenas para redigir, **jamais** para avaliar — nada de variante ou avaliação inventada

## 4.7. M9 — Player Analytics

### Fatia A — Resultados, só no front

1. [x] Vitórias, empates e derrotas, por cor e por controle de tempo (`#/estatisticas`)
2. [x] Conferir na tela, com partidas reais

### Fatia B — Qualidade dos lances (ADR-048)

1. [x] Precisão média, distribuição de classificações e erros por partida no perfil
2. [x] Conferir na tela: reabrir partidas já analisadas e olhar o perfil

### Depois, se fizer falta

1. [ ] Desempenho por fase do jogo
2. [ ] Padrões de erro por tipo (garfo, peça sem defesa) e recomendações de treinamento

### Perfil (ADR-046)

1. [x] Selo de origem e de análise com precisão no histórico
2. [x] Tela `#/perfil`: conta, números, gráficos e últimas partidas
3. [x] Conferir na tela

## 4.8. M10 — Autenticação e contas ✅ **concluída e verificada**

**Objetivo.** Trocar o `x-player-id` por identidade de verdade, para que o
histórico pertença a um usuário e não a um `localStorage`. Porquês e limites na
**ADR-039**; contrato em `apps/api/src/routes/auth.ts` e `apps/api/src/auth/`.

1. [x] Credencial no `Player` (`email` + hash de senha) e tabela `sessions`
2. [x] `register`, `login`, `logout` e `me`, com sessão em cookie `httpOnly`
3. [x] Rotas de partida pela sessão; o `x-player-id` deixou de ser identidade
4. [x] Só o dono lê e altera a partida
5. [x] Registrar adota as partidas anônimas daquele navegador
6. [x] Tela de conta (`#/conta`); sem sessão, o histórico pede login
7. [x] Histórico por usuário
8. [x] Conferir na tela
9. [ ] _Depois, se fizer falta:_ OAuth e recuperação de senha

> Limite de tentativas de login entregue depois (ADR-045).

> Não entra aqui: multiplayer, matchmaking, rating e rankings continuam na
> Fase 6. Autenticação é pré-requisito deles, não a feature deles.

## 4.9. M11 — Linhas alternativas no review ✅ **concluída e verificada**

**Objetivo.** No review, poder jogar um lance diferente do que foi jogado e ver
como teria sido — a análise segue a partir dessa nova linha, como no chess.com.
A partida vira o tronco; o que o usuário explora vira um ramo.

**Depende da M7 fatia B:** os três melhores lances já aparecem no painel
(ADR-025), e a exploração é o passo natural — clicar num candidato e continuar
dali. Também se beneficia da M6 (análise fora da aba), mas **não depende dela**:
o motor WASM já analisa posição arbitrária sob demanda.

**Versão enxuta primeiro:** o ramo vive só na aba, em memória, sem persistência
e sem nome — exatamente como o review da M5 (ADR-018). Persistir variante é
tabela nova mais endpoint novo para um ganho que o front resolve; só vale se o
uso real mostrar que descartar o ramo no F5 incomoda.

1. [x] Um ramo linear a partir da partida (`variation.ts`, ADR-038)
2. [x] Entrar no ramo jogando no tabuleiro, ou pelo ▶ de um candidato do painel
3. [x] Navegação: voltar à partida, andar dentro do ramo, descartar o ramo
4. [x] Análise sob demanda das posições do ramo, com cache por FEN
5. [x] Sem classificação dentro do ramo: só avaliação e melhores lances
6. [x] Conferir na tela
7. [ ] _Depois, se fizer falta:_ árvore com vários ramos, variante aninhada na lista de lances, persistir e exportar no PGN

## 4.10. Depois (Fase 6)

Fora de escopo até as milestones acima fecharem: puzzles personalizados,
treinamento de aberturas e finais, integração com Lichess/Chess.com,
multiplayer, matchmaking, rating, rankings, torneios.

- **Importar partida via PGN** (ex.: exportado do chess.com) para revisar aqui
  (ADR-037, antecipada):
  1. [x] Conferir na tela o fluxo importar → analisar com uma partida real
  2. [x] Salvar a importação
  3. [x] Ler o resultado do cabeçalho (`Result`)
  4. [x] Mostrar os nomes dos jogadores (`White`/`Black`)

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
