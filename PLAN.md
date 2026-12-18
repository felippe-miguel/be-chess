# ChessLab — Plano de Execução

**Atualizado em:** 2026-12-13
**Estado atual:** Milestone 5 implementada (jogo hot-seat, partida contra o computador, persistência de partidas, relógio de xadrez e review da partida no navegador), aguardando verificação manual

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

| #      | Milestone                   | Fase do `review.md` | Status       |
| ------ | --------------------------- | ------------------- | ------------ |
| **M1** | Jogo hot-seat no navegador  | 1 + parte da 2      | ✅ concluída |
| **M2** | Partida contra o computador | 6 (antecipada)      | ✅ concluída |
| **M3** | Persistência de partidas    | 2                   | ✅ concluída |
| **M4** | Relógio de xadrez           | 2                   | ✅ concluída |
| **M5** | Review no navegador         | 3                   | ✅ concluída |
| **M6** | Análise no servidor         | 3                   | ⬜ adiada    |
| **M7** | Classificação de lances     | 4                   | 🔶 em curso  |
| **M8** | Chess Coach (explicações)   | 4                   | ⬜ pendente  |
| **M9** | Player Analytics            | 5                   | ⬜ pendente  |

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

O detalhe de **o que** foi escrito está no código e no `git log`; aqui fica só
o mapa, para localizar a origem de cada parte.

| Milestone                             | Commits                                           | O que entrou                                                                                                                                                                                                                                                                | ADRs             |
| ------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| **M1** Fundação e jogo hot-seat ✅    | `6d6eddb` `01aa142` `1dd0097` `de4da01` `2a174c8` | Monorepo pnpm, TS 6.x, ESLint/Prettier/Vitest, Compose `api`+`web`; `chess-core` (tipos puros, `ChessJsRules`, UCI, PGN); API Fastify com `/health`; tabuleiro interativo completo no `web`                                                                                 | 001–004, 008–010 |
| **M2** Partida contra o computador ✅ | `312f1b1` `bd0b45f`                               | `chess-engine` (interface agnóstica, parser UCI puro, ladder de força em Elo, adaptador WASM) + Stockfish 19 lite; setup de modo/lado/nível e turno da engine no `web`                                                                                                      | 005, 006, 016    |
| **M3** Persistência de partidas ✅    | `792242d`                                         | Postgres no Compose; `packages/database` (schema Drizzle + `GameRepository`); `packages/game-domain` (entidades e transições puras); endpoints de partida com revalidação no servidor; sync, retomada no boot e histórico no `web`                                          | 011–015          |
| **M4** Relógio de xadrez ✅           | _este commit_                                     | Modelo puro de relógio em `game-domain` (incremento, bandeira, `claimTimeout`); `time_control`/`clock` em `games` e `clock_remaining_ms` em `game_moves`; `POST /games/:id/timeout` e `serverNow` nas respostas; presets 1+0 / 3+2 / 10+0 e relógio dos dois lados no `web` | 017              |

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

| Item                                                                                                                                                                                        | Onde                                            | Quando resolver                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------ |
| Imagem Docker da API roda TS via `tsx` com devDependencies (~795 MB)                                                                                                                        | ADR-001 / ADR-010                               | antes de deploy remoto                           |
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

## 4.1. M3 — Persistência de partidas ✅ **concluída**

Resumo, commits e a lição da milestone estão no §2. O passo a passo detalhado
foi removido depois da conclusão: o contrato real vive no schema
(`packages/database/src/schema.ts`), nas rotas (`apps/api/src/routes/games.ts`)
e nas transições (`packages/game-domain/src/game.ts`), que são a fonte de
verdade a partir de agora.

## 4.2. M4 — Relógio de xadrez ✅ **concluída**

**Objetivo.** Controle de tempo real, previsto no `review.md` §2.1.

1. [x] Modelo puro de relógio (incremento, queda de bandeira), testável em Node
2. [x] Controles de tempo: bullet 1+0 / blitz 3+2 / rápida 10+0 / sem relógio
3. [x] Encerrar partida por tempo, com `result` correto
4. [x] Persistir `time_control` na partida e `clock_remaining_ms` por lance
5. [x] UI de relógio para os dois lados, indicando qual está correndo

**A decisão que organizou a milestone** está no ADR-017: o servidor é a
autoridade sobre o tempo, e a bandeira cai por reivindicação verificada
(`POST /games/:id/timeout`), sem timer no servidor. O cliente interpola o
relógio apenas para exibir, calibrado pelo `serverNow` de cada resposta.

**Verificação por fazer (manual, do Felippe).** O relógio na tela — correndo,
trocando de lado, incremento, bandeira — não tem cobertura automatizada: é
teste de interação, feito à mão no navegador. O que está coberto por teste é o
código: 361 testes, incluindo o modelo puro de relógio, a ida e volta no
repositório e os endpoints via `inject()`.

## 4.3. M5 — Review no navegador ✅ **concluída**

**Objetivo.** Avaliar os lances de uma partida e mostrar isso na tela, com o
mínimo de infraestrutura — é a fatia que valida se o review serve para alguma
coisa antes de pagar por worker, fila e tabela.

1. [x] Normalização de avaliação para **centipawns do ponto de vista das brancas** (ADR-005)
2. [x] Análise de **N+1 posições** para N lances, não 2N (ADR-006)
3. [x] Cálculo de Centipawn Loss, com testes dedicados
4. [x] Casos especiais cobertos: mate forçado, mate já no tabuleiro, empate, inversão de vantagem, avaliação extrema (teto de ±1000 cp)
5. [x] Execução no navegador com o Stockfish WASM que já existe, em profundidade fixa, com progresso e interrupção
6. [x] UI: gráfico de avaliação navegável, médias por lado e piores lances

**A decisão que organizou a milestone** está no ADR-018: a M5 e a M6 trocaram
de lugar. O review roda no navegador, sem persistência, e os módulos puros
vivem em `apps/web/src/features/review/` até a M6 movê-los para um pacote.

**O que esta milestone deliberadamente não faz:** a análise não sobrevive ao
F5, não roda em lote nem fora da aba, e usa `MultiPV 1` — então `Great` e
`Brilliant`, que precisam da segunda e terceira linha, seguem fora de alcance
até a M7. Classificação de lances também não entra aqui.

**Verificação feita (manual, 2026-12-18): sem ajuste necessário.** O roteiro
abaixo fica registrado para a próxima fatia repetir o que importa. Rodar o
review numa partida de verdade e conferir: o gráfico acompanha o que aconteceu na partida; clicar no
gráfico e em "piores lances" navega para o ply certo; um lance ruim conhecido
aparece com CPL alto; interromper no meio não trava a aba; jogar um lance novo
descarta a análise anterior.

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

### Fatia A — CPL e contexto ✅ **concluída** (verificada no navegador em 2026-12-18)

1. [x] `classification.ts` em `apps/web/src/features/review/` com limiares **configuráveis**, não hardcoded — pacote só quando a M6 mover o review (ADR-020)
2. [x] Camada baseada em CPL: `Best`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`
3. [x] `Missed win` — posição ganha jogada fora, refinando `Mistake`/`Blunder`
4. [x] `Forced` — posição anterior com um único lance legal
5. [x] Normalizar para a perspectiva do jogador **apenas aqui**, nunca na persistência (ADR-005)
6. [x] Precisão da partida pela curva de chance de vitória, não pelo CPL médio (ADR-020)
7. [x] Testes por categoria e dos limites de cada limiar
8. [x] UI: símbolo por lance na lista, rótulo do lance exibido, precisão por lado e contagem por categoria
9. [x] Selo da categoria sobre a casa de destino do lance, no próprio tabuleiro (ADR-021)
10. [x] Seta do melhor lance no tabuleiro, com checkbox para desligar (ADR-021)
11. [x] Barra lateral em duas colunas na aba de review, para a navegação não cair abaixo da dobra (ADR-022)

**Verificação por fazer (manual, do Felippe).** Rodar o review numa partida de
verdade e conferir: um lance ruim conhecido recebe `?` ou `??`; a precisão dos
dois lados faz sentido comparada ao que aconteceu na partida; uma vitória
jogada fora aparece como "Chance perdida" e não como erro qualquer; lance de
resposta única aparece como "Forçado" e não como erro grave; o símbolo continua
legível na célula destacada da lista de lances.

No tabuleiro: o selo aparece na casa de destino sem tapar a peça e sem bloquear
o clique nem o arraste; os destaques de último lance, xeque e destinos legais
continuam aparecendo com o selo na tela (o `squareRenderer` substitui a casa —
ver ADR-021); a seta do melhor lance aponta um lance que faz sentido **naquela**
posição; o checkbox liga e desliga a seta; o selo continua legível no tabuleiro
girado e na largura do celular.

No layout da aba de review: a navegação fica visível junto com o tabuleiro, sem
rolar; a coluna de review não espreme o tabuleiro; estreitando a janela, a
coluna de review desce inteira em vez de espremer as outras; as abas "Partida" e
"Novo jogo" continuam com uma coluna só.

**Limiares a calibrar.** `DEFAULT_THRESHOLDS` (20 / 50 / 100 / 250 cp, decisivo
em 500) é o ponto de partida dos sites de review, não medição deste projeto.
São parâmetro justamente para ajustar depois de olhar partida real.

### Fatia B — MultiPV ⬜ pendente

1. [ ] `multiPv: 3` no `bestMove()` do review e as linhas guardadas em `PositionAnalysis`
2. [ ] `Great` (lance decisivo: só uma linha mantém a vantagem)
3. [ ] `Brilliant` (sacrifício material são, com recurso tático) — heurística, não só CPL
4. [ ] Medir quanto o MultiPV 3 atrasa a análise no WASM; se doer, é argumento para a M6

### Fatia C — `Book` ✅ **implementada; primeira verificação encontrou um bug, corrigido**

Base escolhida e implementada antes da fatia B, a pedido. Decisão e porquês no
ADR-024.

1. [x] `scripts/generate-openings.mjs` converte o dataset CC0 do Lichess em `public/openings.json` — 7982 posições, 3332 linhas nomeadas, 730 KB (97 KB gzip)
2. [x] `openingBook.ts` puro, indexado por **posição** (EPD), então transposição entra de graça
3. [x] `book` na cadeia de classificação entre `forced` e `best`, ignorando o CPL
4. [x] Teoria sequencial: sai-se dela uma vez só, mas o **nome** carrega para a frente
5. [x] Nome + código ECO na aba de review; selo `≡` violeta na lista e no tabuleiro
6. [x] Dado buscado com `fetch` de `public/`, fora do bundle — o JS ficou em 399 KB, igual ao de antes
7. [x] Testes de EPD, transposição, saída da teoria, validação do JSON e carregamento do nome
8. [x] `openingBookSource.ts`: carregamento testável, valida o conteúdo em vez do status HTTP e registra a falha no console

**Bug da primeira verificação (2026-12-18), corrigido.** Os lances de teoria
apareciam como "bons". A classificação estava certa; o `try_files` do nginx
devolvia o `index.html` com **status 200** para `/openings.json` num container
cujo build precedia o arquivo, e o carregador engolia o erro. Ver ADR-024. O
container foi reconstruído; `/openings.json` responde `application/json` na
8080 e na 5173.

**Verificação por fazer (manual, do Felippe).** Abrir uma partida que comece
por uma abertura conhecida e conferir: os primeiros lances aparecem como
"Teoria" com o selo `≡`, e o nome da linha com o código ECO aparece no painel;
no primeiro lance fora do livro a categoria volta a ser a do CPL, e o nome da
abertura **continua** na tela nos lances seguintes; uma partida de lances
esquisitos desde o início não mostra nome nenhum; navegando para trás, o nome
acompanha o ply exibido. Com a aba de rede aberta, `openings.json` é baixado uma
vez só.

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
