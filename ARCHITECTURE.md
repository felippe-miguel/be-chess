# ChessLab — Decisões Arquiteturais

Registro das decisões técnicas relevantes e seus trade-offs. A visão e o escopo
funcional do produto estão em [`review.md`](./review.md); este documento cobre
apenas o **porquê** das escolhas de implementação.

Cada decisão registra o contexto, a escolha e o que foi descartado. Quando uma
decisão for revertida, ela não deve ser apagada — marque como substituída e
adicione a nova.

O **estado** de cada feature não mora aqui: está em [`PLAN.md`](./PLAN.md). Este
arquivo só envelhece quando uma decisão é revertida.

---

## ADR-001 — Pacotes internos consumidos como fonte TypeScript, sem build step

**Contexto.** Num monorepo, pacotes internos normalmente precisam ser compilados
antes de serem consumidos, o que exige orquestração de build e torna o ciclo de
desenvolvimento mais lento.

**Decisão.** Os pacotes em `packages/*` declaram `main`, `types` e `exports`
apontando diretamente para `src/index.ts`. Não há etapa de build. A API roda via
`tsx` e o frontend via Vite — ambos transpilam TypeScript on the fly. A
verificação de tipos é centralizada num único `tsc --noEmit` na raiz.

**Consequências.** O ciclo de desenvolvimento não tem build intermediário e um
"go to definition" leva ao código real, não a um `.d.ts` gerado. Em contrapartida,
a imagem Docker da API executa TypeScript via `tsx` em tempo de execução e
carrega as `devDependencies`, o que a deixa grande (~795 MB). Aceitável enquanto
o alvo é execução local; antes de qualquer deploy remoto a API deve passar a ser
empacotada (ADR-010).

**Descartado.** TypeScript project references e builds por pacote — custo de
configuração desproporcional ao tamanho atual do projeto.

---

## ADR-002 — As regras do xadrez ficam atrás de uma interface própria

**Contexto.** O projeto usa `chess.js` para não reimplementar as regras do
xadrez, mas não deve ficar preso a essa biblioteca.

**Decisão.** `packages/chess-core` define as interfaces `ChessRules` e
`ChessGame` e os tipos do domínio (`Fen`, `Uci`, `San`, `AppliedMove`,
`GameStateSnapshot`, …) em `types.ts` e `rules.ts`. A implementação
`ChessJsRules` encapsula `chess.js` e **nenhum tipo da biblioteca aparece em
assinatura pública**. `chess.js` é dependência exclusiva deste pacote; nenhum
outro lugar da aplicação pode importá-la.

**Consequências.** Substituir a biblioteca significa escrever um novo adaptador
e manter os testes passando. Em troca, o restante da aplicação é indiferente à
escolha.

**Detalhes que o adaptador normaliza:**

- `chess.js` **lança exceção** em lance ilegal. `ChessGame.move()` retorna `null`
  e nunca lança, deixando o estado intacto.
- `chess.js` **não** assume dama ao promover sem especificar a peça — ele lança.
  Nosso contrato retorna `null`, e a UI é obrigada a perguntar ao usuário.
- `isDraw()` da biblioteca agrupa todos os tipos de empate. Nosso
  `GameOverReason` é específico (`stalemate`, `insufficient_material`,
  `threefold_repetition`, `fifty_move_rule`), porque a UI e o futuro Coach
  precisam dizer ao jogador **qual** empate aconteceu.
- `AppliedMove` carrega `fenBefore` e `fenAfter`, o que torna o histórico
  auto-suficiente para reconstruir qualquer posição sem reexecutar a partida.

---

## ADR-003 — A primeira entrega é hot-seat e roda inteiramente no cliente

**Contexto.** O `review.md` propõe como primeira milestone uma "Foundation"
com monorepo, API, PostgreSQL e Docker — sem nada jogável.

**Decisão.** A primeira entrega é um jogo jogável: uma partida local em que o
usuário joga os dois lados. Sem engine, sem análise, sem persistência. As regras
rodam no navegador via `@chesslab/chess-core`.

**Justificativa.** Jogo real é o teste mais severo das regras. Roque, en passant,
promoção, afogamento e repetição tripla são exatamente onde implementações de
xadrez erram, e nenhuma quantidade de infraestrutura valida isso. Entregar algo
jogável primeiro também significa que a primeira milestone tem valor observável
em vez de apenas estrutura.

**Consequências.** A API existe como esqueleto honesto (ADR-004) e o PostgreSQL
foi adiado para a Fase 2, quando houver algo para persistir.

---

## ADR-004 — A API é um esqueleto deliberado, sem banco e sem endpoints de partida

**Contexto.** O princípio "client-server desde o início" do `review.md` tensiona
com o princípio "evitar abstrações prematuras". No hot-seat, o servidor não tem
nada a fazer.

**Decisão.** `apps/api` existe com um único endpoint real, `GET /api/v1/health`,
mais configuração validada, envelope de erro consistente
(`{ error: { code, message } }`) e shutdown gracioso. **Não** foram criados
endpoints de partida, nem ORM, nem serviço de banco no Compose.

**Justificativa.** O que precisa existir desde já é a **forma**: o prefixo
`/api/v1`, as convenções de erro e configuração, e o `buildApp()` separado do
`listen()` para permitir testes via `inject()`. Rotas vazias para features
inexistentes seriam exatamente a abstração prematura que o projeto proíbe.

**Consequências.** O frontend exibe o status da API como informação secundária e
**permanece totalmente jogável com o backend desligado** — isso é um requisito,
não um acidente.

**Parcialmente substituído pelos ADR-011 a ADR-015** (M3): banco, ORM e
endpoints de partida passaram a existir quando houve feature que os
justificasse. O que **continua valendo** é a consequência acima — jogar sem API
— e o `buildApp()` separado do `listen()`, que é a base dos testes via
`inject()`.

---

## ADR-005 — Avaliações serão persistidas sempre do ponto de vista das brancas

**Contexto.** O `review.md` sugeria normalizar as avaliações "para o jogador que
realizou a jogada". Essa é a principal fonte de bugs de sinal em sistemas de
game review.

**Decisão.** Toda avaliação persistida usa a convenção **centipawns do ponto de
vista das brancas** (positivo = brancas melhor). A normalização para a
perspectiva do jogador acontece **apenas** na camada de classificação e de
apresentação.

**Justificativa.** Com essa convenção, `evaluation_after` do ply _N_ e
`evaluation_before` do ply _N+1_ descrevem a mesma posição e devem ser o mesmo
número — o que torna a análise auditável e recomputável. Normalizando por
jogador, o sinal alterna a cada ply e qualquer comparação cruzada passa a exigir
raciocínio sobre paridade.

**Status.** Implementado na M5 em `apps/web/src/features/review/evaluation.ts`
(`toWhitePovCp` exige o lado que joga como parâmetro, em vez de deduzi-lo da
paridade do ply). A normalização para a perspectiva do jogador acontece só no
cálculo de CPL e na apresentação.

---

## ADR-006 — Uma análise de engine por posição, não duas por lance

**Contexto.** O fluxo descrito no `review.md` analisa a posição anterior e a
posição resultante de cada lance, ou seja 2N análises para N lances.

**Decisão.** Analisar **N+1 posições** para N lances. A posição resultante do ply
_N_ é a posição anterior do ply _N+1_; analisá-la duas vezes é trabalho
duplicado. A melhor jogada, a segunda e a terceira melhores — necessárias para
`Best`, `Great` e `Brilliant` — vêm da mesma chamada, configurando `MultiPV 3`.

**Consequências.** Reduz o tempo de análise de uma partida em aproximadamente
metade, sem perda de informação.

**Status.** As N+1 posições estão implementadas na M5
(`reviewModel.positionsToAnalyze`). O `MultiPV 3` não: o review do navegador
pede uma linha só, e a segunda e a terceira chegam com a engine nativa na M6
(ver ADR-018).

---

## ADR-007 — `chess-core` cuida de regras; entidades da aplicação vão para `game-domain`

**Contexto.** O `review.md` lista `chess-core` e `game-domain` como pacotes
distintos sem diferenciar suas responsabilidades.

**Decisão.** A fronteira é:

- **`chess-core`** — regras. Conhece FEN, UCI, SAN, legalidade e fim de partida.
  Não conhece "partida", "jogador" nem "análise".
- **`game-domain`** — entidades da aplicação (`Game`, `Player`, `GameAnalysis`),
  estados e transições. Usa `chess-core`; não conhece banco nem HTTP.

**Consequências.** `game-domain` **ainda não existe**. Será criado na Fase 2,
quando houver persistência e ciclo de vida de partida para modelar. Dos oito
pacotes previstos no `review.md`, apenas `chess-core` e `chess-engine` existem
hoje — os demais nascem junto com o código que os justifica.

---

## ADR-008 — Lógica não trivial da UI é extraída para módulos puros e testáveis em Node

**Contexto.** Testar componentes React exigiria `jsdom` e
`@testing-library/react`. A lógica realmente propensa a erro na UI não é a
renderização.

**Decisão.** `apps/web/src/features/game/moveResolution.ts` concentra as partes
delicadas — detecção de promoção a partir da lista de lances legais, FEN por
ply, deduplicação de destinos, agrupamento PGN-style, texto do resultado — sem
nenhum import de React ou DOM. É testado em Vitest com `environment: "node"`.
`useChessGame` apenas adapta isso ao React.

**Consequências.** Nenhuma dependência de teste adicional, e a lógica sensível
fica coberta. A renderização em si não tem teste automatizado.

**Revisto na M4:** a frase original previa Playwright "quando houver fluxo
multi-tela que justifique". Não haverá, por nossa mão — teste de interação com a
tela é verificação manual do Felippe, não trabalho de agente. O Playwright nunca
chegou a ser instalado. Isso **reforça** a decisão acima em vez de contrariá-la:
tudo que puder ser julgado por código sai do React e vira módulo puro, porque
essa é a única camada que ganha teste automatizado.

---

## ADR-009 — `ChessGame` é mutável; o React guarda dados derivados

**Contexto.** As regras de repetição tripla e dos cinquenta movimentos dependem
do histórico, então a partida precisa ser dona da sua sequência de lances. Isso
torna `ChessGame` mutável, e um objeto mutável não funciona como valor de
`useState`.

**Decisão.** A instância vive num `useRef`. Após toda mutação, um `sync()`
recalcula `snapshot` e `history` para o estado do React. A renderização lê
exclusivamente esse estado derivado.

**Consequências.** Quem adicionar uma nova operação mutante **precisa** chamar
`sync()`, ou a UI não re-renderiza e a falha é silenciosa. Para inspecionar uma
posição arbitrária (por exemplo destacar o rei em xeque durante a navegação pelo
histórico), cria-se uma partida descartável com
`chessRules.createGame({ fen })` em vez de navegar na partida ativa.

---

## ADR-010 — Docker Compose valida a topologia; `pnpm dev` é o ciclo diário

**Decisão.** O Compose sobe três serviços: `postgres` (volume nomeado
`postgres-data` e healthcheck por `pg_isready`, desde a M3), `api` e `web`
(nginx servindo o build estático e fazendo proxy de `/api/` para o container da
API). O `api` espera o `postgres` saudável e o `web` espera o `api` saudável,
cujo healthcheck vive no `api.Dockerfile` e não no Compose.

As portas do host são configuráveis via `API_PORT`, `WEB_PORT` e
`POSTGRES_PORT` (ver `.env.example`), porque a 3000 e a 5432 frequentemente já
estão ocupadas. Por esse mesmo motivo o `pnpm dev` local também usa a 3100
(default de `PORT` em `apps/api/src/config.ts`, para onde o proxy do
`vite.config.ts` aponta): na 3000 as requisições iam silenciosamente para outro
projeto da máquina. Dentro da rede do Compose os serviços continuam na 3000 e
na 5432, então trocar a porta do host não afeta o `nginx` nem a API.

**Consequência para as imagens.** Como os pacotes internos são consumidos como
fonte TS (ADR-001) e cada `tsconfig.json` estende o `tsconfig.base.json` da
raiz, os dois Dockerfiles precisam copiar esse arquivo junto dos manifestos —
sem ele o esbuild do Vite falha no build e o `tsx` falharia em tempo de
execução.

**Pendência conhecida.** O proxy `/api` do `vite.config.ts` vale apenas para
`vite dev`; o build estático depende do nginx para isso. A pendência da imagem
da API — que executava TypeScript via `tsx` com `devDependencies` instaladas —
foi resolvida pelo ADR-023.

---

## ADR-011 — Identidade do jogador é um UUID local, sem autenticação

> Substituída pela ADR-039.

**Contexto.** A M3 persiste partidas, mas autenticação só entra na Fase 6. Ainda
assim, `games` precisa de um dono desde a primeira migration — a alternativa é
uma migration de dados depois.

**Decisão.** O cliente gera um UUID na primeira visita, guarda em
`localStorage` e o envia em toda requisição de partida. A API faz upsert em
`players` e usa esse id em `games.player_id`. Nenhuma credencial, nenhuma
sessão: o UUID identifica, não autentica.

**Justificativa.** O schema já modela múltiplos jogadores, então a Fase 6 pluga
autenticação associando o UUID existente a uma conta, sem backfill nem mudança
de forma das tabelas. E o histórico fica naturalmente separado por navegador.

**Consequências.** Limpar o `localStorage` perde o acesso ao histórico — aceitável
enquanto não há conta. O id vem do cliente, então **não é confiável como
autorização**: qualquer um pode enviar o UUID de outro. Isso é explicitamente
tolerado nesta fase e deve ser revisto junto com a autenticação; nenhuma
decisão posterior pode assumir que `player_id` é uma afirmação verificada.

**Descartado.** Um jogador único criado por seed na migration — o histórico
seria compartilhado por qualquer navegador que abrisse a aplicação. E omitir
`players` na M3, criando-a só na M9 — empurraria uma migration de dados para
quando já houvesse partidas salvas.

---

## ADR-012 — O servidor é a autoridade sobre a legalidade dos lances

**Contexto.** As regras já rodam no navegador via `chess-core` (ADR-003), então
revalidar no servidor é, à primeira vista, trabalho repetido.

**Decisão.** `POST /api/v1/games/:id/moves` reconstrói a posição a partir dos
lances persistidos, valida o lance com `chess-core` e rejeita o ilegal com o
envelope de erro padrão. O cliente nunca é a fonte de verdade sobre legalidade.

**Justificativa.** A sequência de lances é a fonte de verdade de toda a Fase 3:
a análise de engine, o Centipawn Loss e a classificação são recomputados a
partir dela. Uma partida corrompida por um bug de UI ou por uma requisição
manipulada não falha na hora — ela falha depois, dentro do worker de análise,
onde o diagnóstico é muito mais caro. A validação no servidor é a única barreira
que mantém o invariante "toda partida persistida é uma partida legal".

**Consequências.** `games` guarda o FEN corrente como **cache** para evitar
replay do histórico a cada lance, mas a sequência em `game_moves` permanece a
fonte de verdade — é ela que a constraint única `(game_id, ply)` protege, e é
dela que qualquer posição pode ser reconstruída. Divergência entre o cache e o
replay é um bug, não um estado válido.

**Descartado.** Confiar no cliente e validar apenas no import de PGN. Barato,
mas transforma qualquer bug de front-end em dado permanentemente inválido.

---

## ADR-013 — Partida contra o computador é uma partida normal com metadado de engine

**Contexto.** A M2 entregou partidas contra o Stockfish WASM com nível
selecionável. A M3 precisa decidir se elas vivem no mesmo modelo das partidas
hot-seat.

**Decisão.** Uma única tabela `games`, com `opponent_type` (`human` | `engine`)
e colunas de engine preenchidas apenas quando aplicável: `engine_name`,
`engine_elo`, `engine_level`. O `StrengthLevel` de `packages/chess-engine` passa
a ser dado persistido — e `unlimited` continua sendo flag booleana, não
`elo: Infinity`, justamente para sobreviver ao round-trip de JSON e de banco.

**Justificativa.** Listagem, navegação, import/export e todo o caminho de
análise da Fase 3 ficam com um único fluxo. Além disso, a M5 já vai precisar
registrar `engine_name`, `engine_version`, `engine_depth` e `engine_config` por
reprodutibilidade (ADR-006) — é a mesma família de colunas, agora no lugar certo.

**Consequências.** As colunas de engine são anuláveis, e a coerência entre
`opponent_type` e elas é um invariante do `game-domain`, não do schema.

**Descartado.** Tabela ou tipo separado para partidas contra engine — duplicaria
endpoints, listagem e caminho de análise para um metadado de três colunas.

---

## ADR-014 — Endpoints são testados contra um repositório em memória

**Contexto.** Os testes de integração da API via `inject()` tocam persistência.
Se dependerem de um Postgres de verdade, `pnpm test` deixa de rodar numa
máquina sem Docker — e `pnpm test` é o sinal de saúde do projeto.

**Decisão.** `GameRepository` é uma interface em `packages/database` com duas
implementações: `DrizzleGameRepository` (produção) e `InMemoryGameRepository`
(dublê de teste, com a mesma semântica, inclusive o conflito de ply). Os
endpoints recebem o repositório por injeção em `buildApp({ repository })`. Uma
suíte de contrato única roda contra as duas implementações; contra a Drizzle ela
só roda quando `DATABASE_TEST_URL` estiver definida, e é pulada sem falhar
quando não estiver.

**Justificativa.** A lógica que erra não é o SQL de um insert, é a validação de
lance, o mapeamento e os códigos de erro — e isso a suíte em memória cobre
inteira, em milissegundos. A suíte de contrato compartilhada é o que impede o
dublê de divergir da implementação real.

**Consequências.** `pnpm test` continua verde sem Docker, mas o SQL real só é
exercitado por quem rodar com `DATABASE_TEST_URL`. Qualquer comportamento novo
no repositório entra **na suíte de contrato**, nunca num teste de uma
implementação só.

**Descartado.** Testes que exigem Postgres sempre (quebram a máquina sem
Docker) e `vi.mock` do Drizzle (testaria o mock, não o contrato).

---

## ADR-015 — Navegação entre telas por hash, sem dependência de router

**Contexto.** A M3 introduz uma segunda tela (histórico de partidas) ao lado da
tela de jogo. O reflexo seria adicionar `react-router`.

**Decisão.** Um módulo próprio de ~40 linhas sobre `location.hash` e o evento
`hashchange`: `#/` é a tela de jogo, `#/partidas` o histórico, `#/partidas/:id`
abre uma partida salva. Sem dependência nova.

**Justificativa.** Regra 7 do `PLAN.md` §5: dependência precisa de
justificativa. Para duas rotas e um parâmetro, um router traz loaders, nested
routes e um modelo de dados que o projeto não usa. O hash ainda dá URL
compartilhável e botão "voltar" do navegador funcionando.

**Consequências.** Reavaliar quando aparecer a terceira ou quarta tela com
estado próprio (o dashboard da M9 é o candidato natural) — a troca por um router
de verdade fica contida no módulo e nos pontos que chamam `navigate`.

---

## ADR-016 — Abaixo do mínimo de `UCI_Elo`, a força é limitada por profundidade de busca

**Contexto.** O ladder de níveis começava em "~1000 Elo", mas o `UCI_Elo` do
Stockfish moderno não aceita valor abaixo de ~1320 (o mínimo é lido da própria
engine, ADR da M2). O nível mais fraco, portanto, já era um pedido fora da
faixa: o valor era clampado no mínimo e o déficit compensado derrubando
`Skill Level`. Mesmo com `Skill Level 0`, o resultado continua forte demais para
quem está aprendendo — e não existe opção UCI que vá mais fundo.

**Decisão.** Níveis abaixo do mínimo de `UCI_Elo` passam a limitar também a
**profundidade de busca**: `StrengthLevel` ganha um `depth` opcional e, quando
presente, a busca vira `go depth N` em vez de `go movetime`. Dois degraus novos
entram no pé do ladder, com `depth` 1 e 2.

**Justificativa.** Profundidade 1 ou 2 reproduz o erro característico de um
iniciante — a engine vê a captura imediata e não vê a resposta — em vez de
apenas jogar o mesmo xadrez mais devagar. É também o único mecanismo disponível
sem infraestrutura nova: o `BestMoveRequest` já suportava `depth`, e a escolha
entre tempo e profundidade fica numa função pura (`searchRequestFor`), testada,
fora do React.

**Consequências.** Os rótulos de Elo desses degraus são **aproximações não
calibradas**, e estão marcados como tal: nenhuma medida de rating real foi feita.
`movetimeMs` continua obrigatório no tipo e serve de fallback, mas é ignorado
quando há `depth` — o adaptador WASM dá prioridade a `movetime`, então quem
emite o pedido precisa mandar um ou o outro, nunca os dois. Partidas já
persistidas com os ids antigos continuam resolvendo normalmente.

**Descartado.** Passar um `UCI_Elo` menor do que o mínimo declarado — a engine
simplesmente recusa, e chumbar um valor violaria a regra de ler os limites da
própria engine. E a camada de erro deliberado (MultiPV com escolha ocasional de
uma linha pior), que simula ratings baixos de forma mais convincente mas depende
do `MultiPV` previsto para a M5; fica como escalada se a profundidade limitada
ainda se mostrar forte demais.

---

## ADR-017 — O servidor é a autoridade sobre o tempo, e a bandeira cai por reivindicação verificada

**Contexto.** A M4 introduz relógio. O cliente já tem um loop de animação e
poderia contar o tempo sozinho, como o ADR-003 fez com as regras antes da M3.
Mas tempo é diferente de posição: a posição é verificável depois, pelo replay
dos lances; um relógio adiantado em 20 segundos não deixa rastro nenhum.

**Decisão.** O estado do relógio vive em `games` e só muda por decisão do
servidor, usando o clock do próprio servidor. O cliente recebe um snapshot
(`whiteMs`, `blackMs`, `running`, `runningSince`) mais o `serverNow` de cada
resposta, e interpola localmente **apenas para exibir**. Nenhum número vindo do
cliente entra no cálculo.

A queda de bandeira não tem timer no servidor: ela é avaliada sob demanda, em
dois momentos. Primeiro, dentro de `appendMove` — um lance que chega depois da
bandeira é recusado com `GAME_TIMED_OUT`. Segundo, em
`POST /api/v1/games/:id/timeout`, a **reivindicação**: quando o relógio exibido
zera, o cliente pede o encerramento e o servidor confirma pela sua própria
conta, respondendo `NO_FLAG_FALL` se ainda houver tempo. O cliente avisa que a
bandeira caiu; quem decide que caiu é o servidor.

**Justificativa.** `setTimeout` por partida no processo da API colocaria estado
de partida na memória de uma instância: não sobrevive a restart, não escala para
duas instâncias e cria um caminho de encerramento que nenhum teste de endpoint
alcança sem relógio falso. A avaliação sob demanda mantém o Postgres como único
lugar com estado e deixa toda a lógica de tempo em funções puras que recebem
`now: Date` por parâmetro — testáveis em Node, sem esperar de verdade.

**Consequências.** `GameStateFields` ganha `clock`, então toda mutação de
partida (lance, truncamento, encerramento por tempo) atualiza o relógio na mesma
transação que já atualizava o FEN e o status. O motivo de fim de partida deixa
de ser o `GameOverReason` do `chess-core` e passa a ser o `GameEndReason` do
`game-domain` (`GameOverReason | 'timeout'`): fim por tempo não é uma regra de
xadrez e não entra no pacote de regras.

O relógio começa a correr no **primeiro lance**, não na criação da partida —
sem isso, montar o tabuleiro consumiria tempo de quem joga de brancas.

A consequência mais cara aparece no cliente: a partida cronometrada **deixa de
ser offline-first**. O `web` joga local e sobe o delta depois (ADR-003,
`movesToSync`), e esse delta pode conter vários lances depois de uma falha de
rede — mas o servidor cobra o tempo no instante em que cada lance chega, então
um lote debitaria toda a espera do primeiro lance dele e poderia derrubar a
bandeira de quem jogou dentro do tempo. Por isso, com relógio, o tabuleiro só
aceita o lance seguinte depois que o anterior foi confirmado
(`acceptsMoveNow`): sem servidor não existe relógio autoritativo, e travar é
mais honesto que cobrar o tempo errado. Partida sem relógio continua jogando
offline como antes.

Numa partida contra a engine, o adversário não reivindica nada: se o jogador
deixa a bandeira do Stockfish cair, ninguém pede o encerramento. É aceito nesta
fase — o relógio que importa é o do humano.

**Descartado.** Timer no servidor por partida, pelos motivos acima. E relógio
autoritativo no cliente com o servidor só registrando: barato, mas inútil no
momento em que a partida contra outra pessoa deixar de ser hot-seat, que é
exatamente o rumo da Fase 6.

---

## ADR-018 — O review nasce no navegador; o servidor vem depois

**Contexto.** O plano original punha a engine nativa e o Analysis Worker (fila,
tabelas, processo próprio) **antes** do Game Review. Essa ordem entrega várias
semanas de infraestrutura sem nada na tela, e define o formato da tabela
`move_analysis` por antecipação — antes de existir uma única tela que consuma
avaliação de lance.

**Decisão.** Inverter as duas milestones. O review nasce **no navegador**, com o
Stockfish WASM que já existe desde a M2, sem persistência, sem endpoint e sem
migration: os módulos puros (normalização para o ponto de vista das brancas,
Centipawn Loss, geometria do gráfico) ficam em `apps/web/src/features/review/`,
testados em Node. A ida para o servidor — adaptador nativo via stdio, worker,
`pg-boss` e tabelas — é a milestone seguinte, e começa movendo esses módulos
para `packages/game-review`.

**Justificativa.** As decisões que realmente importam no review são de
**cálculo**, não de infraestrutura: convenção de sinal (ADR-005), N+1 posições
(ADR-006), o que fazer com mate forçado e com avaliação extrema. Todas elas se
decidem e se testam sem fila nenhuma. Rodando no navegador, o formato do dado é
validado jogando; quando a tabela finalmente nascer, ela registra um formato já
usado, em vez de um formato imaginado. Vale também a régua do ADR-007, agora
aplicada a features e não só a pacotes: feature que pede migration **mais**
endpoint **mais** processo novo para um ganho que o front resolve sozinho espera
a sua vez.

**Consequências.** A análise vive só enquanto a aba está aberta — recarregar
descarta, e partida longa no celular sofre. O review usa `MultiPV 1`, então
`Great` e `Brilliant` (que precisam da segunda e terceira linha) continuam fora
de alcance. Os dois limites são conhecidos e estão registrados no `PLAN.md` §3;
nenhum deles impede validar CPL, gráfico e navegação.

**Descartado.** Criar `packages/game-review` já na primeira fatia: o único
consumidor é o front, e um pacote sem segundo consumidor é só uma pasta a mais
no caminho (ADR-007). Também descartado persistir a análise "só para não perder
no F5" — seria a tabela nascendo antes do formato estar validado, que é
exatamente o que esta inversão evita.

## ADR-019 — A barra lateral é agrupada em abas, e cada bloco comprime com `<details>`

**Contexto.** A barra lateral acumulou sete blocos soltos numa coluna só
(configuração, engine, relógio, status, controles, lances, review, PGN). Com o
review da M5 ela passou a exigir rolagem para chegar ao PGN, e blocos que só
interessam em um momento da sessão — configurar partida nova, analisar a
partida terminada — disputavam espaço com os que interessam a cada lance.

**Decisão.** Agrupar os blocos em três abas (`sideTabsModel.ts`): **Partida**
(default: relógio, controles, lances, PGN), **Review** (review, navegação,
lances) e **Novo jogo** (configuração, ações). Cada bloco virou um acordeão
`SidePanelSection`, implementado com `<details>/<summary>` nativo. Status da
partida, banner da engine e rodapé de API ficam **fora** das abas, sempre
visíveis. Um bloco pode aparecer em mais de uma aba — lances e navegação
aparecem em duas —, porque todo o estado do jogo vive no `GameView` e o bloco
é só renderização.

**Justificativa.** `<details>` nativo entrega expandir/recolher, foco e teclado
sem um único `useState` nem `aria-expanded` escrito à mão; o estado de aberto/
fechado é do DOM. A aba ativa é o único estado novo em React, e não é
persistido — persistir custaria um campo novo no schema de preferências por um
ganho que ninguém pediu (mesma régua do ADR-007 aplicada a feature). O status
sair das abas é o ponto que não é estético: esconder "vez das brancas" ou
"xeque" atrás da aba errada seria perder informação do jogo em curso.

**Consequências.** Os atalhos de teclado da navegação saíram do componente de
botões para `useHistoryKeys`, montado uma vez pelo `GameView`: com abas, o
bloco de navegação pode não estar na tela, e as setas precisam funcionar de
qualquer jeito. O `GameControls` ficou só com as ações (novo jogo, desfazer,
girar) e a navegação virou `MoveNavigation`. A moldura dos blocos antigos é
neutralizada dentro de `.panel-section-body`, para não empilhar duas bordas.

**Descartado.** Acordeão em React com estado próprio e persistência em
`localStorage` — mais código e um schema novo para recriar o que o `<details>`
já faz. Também descartado deixar o status dentro da aba "Partida": economiza um
bloco e esconde o estado do jogo.

## ADR-020 — A classificação de lances mora no `web` até o review virar pacote, e a precisão é medida em chance de vitória

**Contexto.** A M5 deixou o review produzindo `MoveReview` com avaliação antes
e depois, CPL e melhor lance da engine — número cru, sem leitura. O `PLAN.md`
§4.5 item 1 previa um `packages/move-classification` para a camada de rótulos,
e o `review.md` §2.5 lista dez categorias.

**Decisão.** A classificação entra como `classification.ts` **dentro de**
`apps/web/src/features/review/`, ao lado dos módulos puros que a M5 deixou
ali, e não como pacote. Cobre o que o CPL e o contexto da posição revelam —
`Best`, `Excellent`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`, mais
`Missed win` (posição ganha jogada fora) e `Forced` (um único lance legal). Os
limiares são parâmetro com default exportado, nunca constante no meio da
lógica. A **precisão** da partida não é derivada do CPL médio: converte cada
avaliação em chance de vitória pela curva logística do Lichess e mede quanto
dessa chance o lance conservou.

**Justificativa.** Um `packages/move-classification` precisaria importar
`MoveReview`, que hoje vive em `apps/web` — a fronteira ficaria invertida, um
pacote dependendo de um app. O pacote nasce quando a M6 mover o review inteiro
para `packages/game-review`, e aí os dois vão juntos; antes disso seria pacote
para abrigar código que ainda não tem onde se apoiar (ADR-007). Sobre a
precisão: centipeão não é linear. Perder 100 cp em posição equilibrada decide a
partida; perder os mesmos 100 cp com +900 não muda nada. Medir precisão direto
no CPL faria uma partida ganha de ponta a ponta parecer cheia de erros, que é
exatamente o oposto do que o número deveria comunicar.

**Consequências.** `MoveReview` ganhou `classification` e `accuracy`, e
`SideSummary` ganhou `accuracy` e a contagem por categoria. `onlyLegalMovePlies`
ficou separado de `buildMoveReviews` porque depende só do histórico, enquanto
as avaliações chegam uma a uma durante a análise: calcular junto refaria o
trabalho a cada posição avaliada, deixando a análise quadrática. Por isso
`useGameReview` passou a memoizar os dois. As cores das categorias são
variáveis CSS (`--class-*`), não dado do módulo puro.

**Descartado.** `Great` e `Brilliant` ficam fora: as duas dependem da segunda e
da terceira linha da engine, e o review ainda roda com `MultiPV 1` — o suporte
existe no adaptador WASM (`multiPv` em `BestMoveRequest`), então é fatia
própria e não depende da M6, como o `PLAN.md` §3 supunha. `Book` ficava fora
enquanto a base de aberturas não fosse escolhida; entrou depois, pelo ADR-024.

## ADR-021 — O review desenha no tabuleiro, e a seta descreve a posição exibida

**Contexto.** Com a classificação pronta (ADR-020), ler o review ainda exigia
olhar para a barra lateral enquanto se navega pelo tabuleiro. Faltava o selo da
categoria sobre a peça jogada e a seta do melhor lance.

**Decisão.** O selo e a seta saem de `boardOverlay.ts`, módulo puro ao lado dos
outros do review, e o `BoardPanel` só renderiza. O selo vai na **casa de
destino** do lance, ancorado no canto superior direito. A seta mostra o melhor
lance **na posição que está na tela**, e não a alternativa ao lance que
produziu essa posição. Uma cor só para a seta; as cores do selo continuam em
CSS (`--class-*`).

**Justificativa.** O ponto que não é óbvio é o da seta. Com o tabuleiro no ply
N, as peças já são as de depois do lance N: desenhar ali a alternativa ao lance
N apontaria casas que naquela posição não existem mais — a origem pode estar
vazia, ocupada por outra peça, ou a peça que faria o lance pode ter sido
capturada. A seta seria desenhável, e errada. Mostrando o melhor lance a partir
da posição exibida, ela é sempre consistente com o que se vê, e "o que teria
sido melhor no lugar do erro" se obtém voltando um lance — gesto que a
navegação já faz e que coloca as peças no lugar certo. A cor única segue do
mesmo raciocínio: a seta sempre significa a mesma coisa, enquanto o selo é que
varia por categoria.

**Consequências.** O `squareRenderer` da `react-chessboard` **substitui a casa
inteira**, inclusive o `<div>` que aplica `squareStyles` — o renderer do
`BoardPanel` reaplica esses estilos, senão último lance, xeque e destinos
legais sumiriam quando houvesse selo. Por isso também ele é passado só quando
há selo, e espalhado condicionalmente no objeto de opções: com
`exactOptionalPropertyTypes` a lib não aceita `undefined` explícito. O selo leva
`pointer-events: none`, ou engoliria o clique da peça embaixo. As setas
controladas sobrevivem à troca de posição: a lib desenha
`[...arrows, ...internalArrows]` e só limpa as internas, as do botão direito do
usuário.

**Descartado.** Uma cor de seta por categoria — obrigaria a duplicar as cores em
TS, que o ADR-020 deixou em CSS de propósito. Também descartado desenhar a seta
da alternativa sobre a posição posterior, pelo motivo acima: dado correto na
posição errada é pior que dado nenhum.

## ADR-022 — Na aba de review a barra lateral é duas colunas

**Contexto.** O ADR-019 agrupou a barra lateral em abas para resolver o excesso
de blocos numa coluna só. O review da M7 cresceu dentro dessa coluna — gráfico,
precisão, contagem por categoria, piores lances — e reintroduziu o mesmo
problema por outro caminho: na aba de review, a navegação ficava abaixo da
dobra, e ou se via a navegação ou o tabuleiro. Enquanto isso sobrava largura dos
dois lados em monitor normal.

**Decisão.** Na aba de review (e só nela) a barra lateral vira **duas colunas**:
a de sempre, com status, abas, navegação e lances, e uma segunda que leva
apenas o bloco "Review da partida". O `.game-view` ganha `game-view-wide`, com
teto de largura de 1792px (880 do tabuleiro + 420 + 420 das laterais + os dois
gaps), e a reserva de largura do `.board-column` dobra de 324px para 648px.

**Justificativa.** A largura lateral já estava lá, sem uso, enquanto a altura
era o recurso escasso — mover o bloco mais alto para uma coluna própria troca o
que falta pelo que sobra. Fazer isso só na aba de review, e não sempre, é o que
mantém as outras abas como estão: nelas uma segunda coluna ficaria quase vazia.
A reserva do `.board-column` precisa dobrar porque, sem ela, o tabuleiro ocupa
justamente a largura de que a segunda coluna precisaria e ela quebra para baixo
mesmo havendo espaço na tela.

**Consequências.** A coluna de review usa `flex: 0 1 420px`, sem o `flex-grow`
da lateral comum: com um bloco só, esticar faria o painel crescer enquanto a
primeira coluna encolhia. Abaixo de 900px, onde o `.game-view` já empilha, essa
base é neutralizada para `auto` — no eixo vertical o `flex-basis` viraria altura
mínima do bloco. O degrau intermediário não precisa de media query própria: o
`flex-wrap` desce a coluna de review sozinha quando não cabe, e o pior caso vira
exatamente o layout anterior.

**Descartado.** Duas colunas em todas as abas — encheria de vazio as abas
"Partida" e "Novo jogo". Também descartado reduzir o review (mover o gráfico
para baixo do tabuleiro, por exemplo): resolveria a altura tirando do review o
que faz dele útil, quando havia largura sobrando ao lado.

**Revisão.** A contagem por categoria saiu da coluna do review e virou um bloco
próprio na **primeira** coluna, logo abaixo de "Lances" (só na aba de review,
como todo o resto desta divisão). É o resumo da mesma lista que está ali em cima
e não muda com a posição exibida — na coluna do review ela só empurrava para
baixo o que muda a cada lance (avaliação atual, candidatos, piores lances).

---

## ADR-023 — A imagem da API roda um bundle; a fonte TS continua sendo o ciclo de dev

**Contexto.** O ADR-001 dispensa build step: os pacotes internos apontam para
`src/index.ts` e a API roda via `tsx`. Isso é ótimo no ciclo diário e péssimo na
imagem. O `api.Dockerfile` carregava o toolchain inteiro para produção —
`corepack`, pnpm, `node_modules` da árvore da API e as `devDependencies`,
porque `tsx` é uma delas — e ainda pagava o custo de transpilar TypeScript no
start do container. O próprio Dockerfile já trazia uma nota admitindo isso, e o
ADR-010 registrava a pendência.

**Decisão.** O estágio de build gera, com esbuild, `dist/server.mjs` e
`dist/migrate.mjs`: dois arquivos únicos e autocontidos. O estágio de runtime
copia só eles e as migrations — sem pnpm, sem `node_modules`, sem TypeScript,
sem código-fonte. O `CMD` é `node dist/server.mjs`.

Isto **não** revoga o ADR-001. Em desenvolvimento nada muda: `tsx` e Vite
continuam consumindo os pacotes como fonte TS, `pnpm typecheck` continua sendo
um `tsc --noEmit` único na raiz, e o bundle não participa de teste nenhum. O
build existe apenas na fronteira do deploy, que é onde o custo do ADR-001
aparecia sem nenhum de seus benefícios.

**Consequências.**

- A extensão é `.mjs`, não `.js`: a imagem não tem `package.json` ao lado do
  bundle, e sem o `"type": "module"` dele o Node leria um `.js` como CommonJS e
  morreria no primeiro `import`.
- O output ESM do esbuild troca `require` por um stub que lança. O `avvio`, que
  é o carregador de plugins do Fastify, chama `require('node:events')`
  dinamicamente — sem um banner que reinjete um `require` real via
  `createRequire`, o servidor morre no primeiro `Fastify()`. Daí o
  `apps/api/build.mjs` ser um script, e não um comando no `package.json`: o
  banner tem aspas aninhadas que não sobreviveriam igual ao `sh` e ao `cmd`.
- `drizzle-kit` não existe mais no runtime, então aplicar migrations deixou de
  ser `drizzle-kit migrate` dentro do container e passou a ser
  `node dist/migrate.mjs`. Quem faz o trabalho é `runMigrations`, em
  `packages/database` — e não em `apps/api` — porque `drizzle-orm` é
  dependência daquele pacote e a fronteira do ADR-007 mantém Drizzle lá.
  Gerar migration continua sendo `pnpm db:generate`, com `drizzle-kit`, na
  máquina de quem desenvolve.
- O `/health` não lê mais a versão do `package.json` em runtime: o manifesto não
  está na imagem. Ela vem de `API_VERSION`, um `ARG`/`ENV` do Dockerfile, e
  chega na rota como opção do plugin, igual ao repositório em `gameRoutes`.
  Esse bug só apareceria em produção, que é o pior lugar para descobri-lo — o
  bundle o antecipou.

**Descartado.** Migrar o backend para Go. Resolveria isto e mais (binário de
~20 MB, RSS menor), mas ao custo de reescrever `apps/api`, `database` e
`game-domain` — e de manter duas implementações de regra, já que o navegador
continuaria precisando das suas. Fica como avaliação futura, começando pelo
worker da M6, que é serviço novo e isolado. O bundle custou uma tarde e não
compromete essa escolha.

---

---

## ADR-024 — A base de aberturas é o dataset CC0 do Lichess, indexada por posição e servida de `public/`

**Contexto.** A classificação `Book` precisa saber se um lance pertence à
teoria de abertura, e nenhuma engine informa isso: Stockfish avalia a posição,
não a bibliografia. Era a última dependência de dados em aberto do projeto (ver
decisões pendentes, agora resolvidas).

**Decisão.** `lichess-org/chess-openings`, convertido por
`apps/web/scripts/generate-openings.mjs` em `apps/web/public/openings.json` —
7982 posições e 3332 linhas nomeadas, 730 KB (97 KB comprimidos). A consulta
vive em `openingBook.ts`, pura e sem conhecer o arquivo.

**Por que esse dataset.** É CC0 (domínio público), o que resolve licenciamento
num repositório público sem cláusula nenhuma, e traz **nome + código ECO**. A
alternativa era um livro Polyglot, que custa mais e entrega menos: diz que o
lance está no livro mas não diz _qual_ linha é, e exige Zobrist hashing, que o
`chess-core` não tem. A API do opening explorer do Lichess daria popularidade
real das linhas, mas põe latência de rede no meio do review e quebra o uso
offline. O nome é justamente o que faz o `Book` valer algo na tela.

**Por que indexar por posição, e não por sequência de lances.** O review já tem
a FEN de cada lance em mãos, e a chave é a EPD — os quatro primeiros campos da
FEN, sem os contadores, que descrevem _como se chegou aqui_ e não _onde se
está_. Casar posição resolve transposição de graça: quem chega na Siciliana por
outra ordem de lances continua na teoria. O efeito é mensurável, e não
hipotético — as 8801 sequências distintas do dataset colapsam em 7982 posições.

**Por que `public/` + `fetch`, e não um `import` de JSON.** Importado como
módulo, o arquivo entraria no grafo do bundle e o TypeScript inferiria um tipo
com uma propriedade por posição só para o `resolveJsonModule` dizer o óbvio.
Servido como asset estático e buscado em runtime, ele chega só quando o review
abre — o bundle ficou em 399 KB, idêntico ao de antes. É o mesmo arranjo que
`copy-engine-assets.mjs` usa para o `.wasm` do Stockfish (ADR-010).

**Por que o JSON é versionado e a geração é manual.** Um `prebuild` que baixa
TSV da internet transformaria falha de rede — ou um rename no repositório do
Lichess — em build quebrado, e o dado muda algumas vezes por ano. Commitar o
resultado troca uma dependência de rede permanente por uma revisão de diff
ocasional. O script é determinístico (linhas e chaves ordenadas) para que essa
revisão mostre só o que mudou de fato.

**A teoria é sequencial, e sai-se dela uma vez só.** No primeiro lance fora da
base a partida deixou a abertura, e os plies seguintes não voltam a ser `book`
ainda que caiam numa posição catalogada. Sem essa regra, um erro grave que por
acaso recai numa posição conhecida apareceria como "teoria", que é o oposto do
que aconteceu. Já o **nome** carrega para a frente: no lance 20 de uma
Siciliana a partida ainda é uma Siciliana.

**Na cadeia de classificação, `book` entra entre `forced` e `best`** — resposta
única não é mérito nem de quem a encontrou na teoria, e saber que o lance é
teoria diz mais ao jogador que saber que a engine concordou com ele. `book`
ignora o CPL de propósito: a linha é resultado de décadas de análise humana, e
os 80 cp que a profundidade 12 do review enxerga não a desmentem.

**O `try_files` do nginx esconde asset ausente, e `response.ok` não serve de
verificação.** Descoberto na primeira verificação manual: os lances de teoria
apareciam como "bons". A causa não era a classificação — era
`try_files $uri $uri/ /index.html` (ADR-010) devolvendo o **`index.html` com
status 200** para `/openings.json` num container cujo build precedia o arquivo.
Com status 200, `response.ok` é `true`, e só o conteúdo denuncia o problema.
Daí `openingBookSource.ts` validar o payload em vez do status, e registrar a
falha no console — a versão anterior engolia o erro em silêncio, que foi
exatamente o que tornou o sintoma difícil de ler. Vale para **qualquer** asset
estático futuro buscado com `fetch`, não só para este.

Pela mesma razão, só o **sucesso** é memoizado: guardar a falha deixaria a
teoria desligada pelo resto da aba mesmo depois de a base voltar.

**Limite conhecido.** Os nomes são em inglês, como o dataset os publica.
Traduzir 3332 linhas seria trabalho sem fim, e nome de abertura circula em
inglês de qualquer forma. A base também não entra em `missed-win`: um lance de
livro que devolve uma posição ganha aparece como teoria, o que é deliberado — o
problema está na escolha da linha, não naquele lance — e há teste fixando o
comportamento para que mudá-lo seja consciente.

---

## ADR-025 — Os melhores lances da posição saem do MultiPV da mesma busca, não de uma análise sob demanda

**Contexto.** O review dizia o que já tinha acontecido: a classificação do
lance jogado e, quando havia erro, qual era o melhor lance. Faltava a outra
metade da pergunta de quem estuda a partida — _e agora, o que se joga aqui?_ —
com as alternativas ranqueadas, não só a primeira.

**Decisão.** A análise de cada posição passa a pedir `multiPv: 3`
(`CANDIDATE_COUNT`), e as três linhas viram `PositionAnalysis.candidates` —
lance, SAN e avaliação, prontos para a tela. O painel de review lista os
candidatos da posição exibida; clicar num deles desenha a seta daquele lance no
tabuleiro, por cima da seta do melhor lance (ADR-021).

**Por que na mesma busca, e não uma análise sob demanda ao navegar.** Analisar
a posição exibida quando o jogador chega nela custaria uma segunda instância da
engine, um ciclo de vida novo (cancelar ao navegar rápido, não concorrer com a
busca do oponente) e avaliações medidas com régua diferente da do CPL. Com
MultiPV, a lista é um subproduto do que o review já fazia: continua **uma busca
por posição** (ADR-006), e o que muda é só quantas linhas ela reporta.

**O preço, que é real.** Com três linhas o Stockfish poda menos, então cada
posição demora mais — a análise inteira fica na casa de 1,5x a 2x do tempo
anterior. É o item 4 da fatia B do `PLAN.md`: se doer em partida longa, é
argumento concreto para a M6 (engine nativa no servidor), não para desligar o
MultiPV.

**Por que descartar linha de profundidade menor.** No aprofundamento
iterativo a engine emite `multipv 1..N` a cada profundidade; parar no meio de
uma iteração deixaria a terceira linha uma profundidade atrás. Exibir junto das
outras duas seria comparar números produzidos com esforços diferentes — o mesmo
erro que o review evita no CPL. `buildCandidates` mantém só as linhas da maior
profundidade recebida, e a lista aparece com dois itens em vez de três.

**Addendum (ADR-030).** `CandidateMove` passou a trazer `continuationSan`: a
variante inteira que a engine calculou para aquela linha, não só o primeiro
lance — o chess.com mostra o mesmo tipo de prévia. O dado já existia em
`EngineLine.pv` desde sempre; só faltava `buildCandidates` converter o resto da
sequência para SAN em vez de descartar depois do primeiro lance. Truncado em 16
plies (`CONTINUATION_PLIES`) porque é prévia de tela, não limite de cálculo.

## ADR-026 — `Great` é o melhor lance **mais** a ausência de um segundo, medida entre as duas primeiras linhas

**Contexto.** Com o MultiPV da ADR-025, a segunda linha da engine passou a
existir em `PositionAnalysis.candidates`. É o dado que faltava para `Great`: o
lance decisivo, aquele em que só uma continuação mantém a posição de pé.

**Decisão.** `great` entra na cadeia de `classifyMove` logo à frente de `best`,
e exige as duas condições juntas: o lance jogado foi o que a engine apontou
(`playedBest`) **e** a segunda melhor linha perdia ao menos `greatGapCp`
centipeões em relação à primeira (`alternativeDropCp`, calculado em
`candidates.ts` na perspectiva de quem jogou). O limiar nasce em 100 cp, no
mesmo `DEFAULT_THRESHOLDS` do resto — parâmetro, não constante solta.

**Por que as duas condições, e não só o gap.** O gap descreve a **posição**, não
o jogador: numa posição de lance único quem erra continua errando, e sem
`playedBest` o rótulo premiaria quem nem achou a linha. Do outro lado, sem o gap
`great` seria só um `best` com outro nome.

**Por que `null` e não zero quando não há segunda linha.** Posição terminal,
lance único ou análise feita com `MultiPV 1` (todo review anterior à ADR-025)
não medem alternativa alguma. Zero diria "não havia diferença" sobre o que
ninguém mediu, e faria todo lance bom de análise antiga virar `best` por um
motivo falso em vez de por falta de dado. `alternativeDropCp` devolve `null`, e
a regra não dispara.

**O que ficou de fora, deliberadamente.** Não há guarda para posição já
decidida: com +900 no placar, muitas continuações mantêm a vitória, então o gap
grande praticamente não aparece — e, quando aparecer, é porque a vitória
realmente dependia daquele lance. Se a calibração mostrar `great` demais em
posição ganha, o ajuste é um limiar, não uma regra nova.

## ADR-027 — O review ao vivo é o mesmo `start()` incremental, chamado por um efeito em vez de por um clique

**Contexto.** Com o review incremental, analisar depois de cada lance já custava
só as posições novas — mas ainda exigia um clique por lance. Jogar e revisar ao
mesmo tempo virava um vai-e-vem de botão.

**Decisão.** Um checkbox no painel de review ("Analisar a cada lance") liga um
efeito que chama o **mesmo** `start()` do botão quando sobra posição por
analisar. Não há caminho de análise novo, nenhuma fila, nenhum segundo motor
vivo entre os lances: o que muda é quem aperta.

**Por que a regra mora fora do React.** `shouldAutoAnalyze` é uma função pura em
`reviewModel.ts` (ADR-008), e não um `if` dentro do efeito, porque ela é
exatamente a condição que impede o laço infinito — disparar com a análise
rodando, ou com a partida inteira avaliada, religaria a análise a cada render.
Regra que, se errada, trava a aba merece teste em Node.

**O que ela recusa, de propósito.** `failed` não tenta de novo: motor que não
respondeu não responde melhor no render seguinte, e repetir viraria laço — um
lance novo reabre a porta sozinho, porque o histórico devolve o estado para
`idle`. `done` com posições pendentes também não dispara: esse é precisamente o
estado em que o jogador apertou "Interromper", e religar ali desfaria o clique.

**O preço na tela, que apareceu no uso.** Analisar a cada lance expôs uma
piscada que o botão escondia: o lance novo troca o ply exibido na hora e a
avaliação dele chega um segundo depois, então tudo que dependia dela sumia e
voltava — a barra de vantagem esvaziava, e a linha de progresso montava e
desmontava, empurrando o painel inteiro. O conserto é de apresentação, em duas
regras: a **barra segura a avaliação anterior atenuada** enquanto a atual é
medida (`evalBarReading`, com `isStale`), porque é honesto — é a avaliação de
onde a partida estava — desde que a tela diga que ainda não foi atualizada; e as
partes que não podem mostrar conteúdo velho (a classificação do lance, a lista
de candidatos) **reservam o espaço** em vez de sumir. Mostrar a classificação do
lance anterior diria a coisa errada sobre o lance que está no tabuleiro; manter
o espaço vazio não diz nada, que é o correto.

**Segunda rodada, vinda do uso: ao vivo o painel fica quieto.** Reservar o
espaço resolveu o pulo do layout, mas não a sensação de piscada — com um segundo
por lance, o aviso "analisando esta posição..." aparecia e sumia antes de dar
tempo de ler, e o que se via era um pisca-pisca a cada lance. Com o ao vivo
**ligado**, então, o painel não anuncia nada: a linha de progresso fica muda, a
barra não se atenua, e o conteúdo do lance anterior **permanece congelado** até a
análise do lance novo chegar e substituí-lo de uma vez (`heldRef` no
`ReviewPanel`). Congelar é defensável porque cada parte diz a que lance pertence
— o SAN está ali — e a espera termina sozinha em um segundo.

Desligado o ao vivo, nada disso vale: posição não analisada continua dizendo que
não foi analisada, e a barra continua atenuada. A diferença é a espera. Ao vivo
ela é de um segundo e termina sozinha; no review manual pode ser a partida
inteira, ou nunca — e aí o estado precisa ser dito, não escondido.

**Desligado por default. Ligado, o review é uma segunda instância do Stockfish
disputando CPU com a da partida, e cada lance recria essa instância (o custo de
`init` do WASM por lance). Em partida contra a engine isso se nota; por isso
quem quer, pede. Se o `init` por lance incomodar, o conserto é manter a
instância viva entre os lances — mudança dentro do hook, sem tocar no contrato.

## ADR-028 — O selo da classificação é preenchido: fundo na cor da categoria, desenho branco

**Contexto.** O selo nascido na M7 era um círculo escuro com borda e símbolo na
cor da categoria. Funcionava, mas a cor aparecia em traço fino — sobre a casa do
tabuleiro e ao lado do SAN, o que se lia primeiro era o fundo preto, não a
categoria.

**Decisão.** Um selo só, `.class-badge`, usado nos quatro lugares em que a
classificação aparece (casa do tabuleiro, lista de lances, rótulo do lance
exibido e contagem por categoria): **fundo** na cor da categoria, desenho sempre
**branco**, círculo sem borda colorida. O que muda entre os quatro é só o
tamanho. No tabuleiro, um anel branco fino separa o selo da casa, clara ou
escura, no lugar da borda de antes.

**A paleta virou cor de fundo, não cor de texto.** Tons dessaturados de
propósito — verde para `Best`/`Excellent`/`Good`, bege para `Book`, azul bebê
para `Great`, amarelo para `Inaccuracy`, laranja salmão para `Mistake`, vermelho
suave para `Chance perdida` e vermelho firme para `Erro grave`. Cor berrante num
disco de 10 a 28 pixels vira ruído, e o selo convive com o tabuleiro.

**Por que dois ícones em SVG e o resto em texto.** `Book` e `Excellent` pedem
livro e joinha, e emoji não serve: `📖` e `👍` vêm coloridos da fonte do sistema,
quando o selo precisa de um desenho branco. Essas duas ganham caminho SVG em
`ClassificationIcon.tsx`, com `fill: currentColor`; as outras continuam sendo o
glifo de `CLASSIFICATION_DISPLAY.symbol` (★, ✓, ?, ?!, ??, ✕, !, □), que é
texto e já herda a cor. Importar uma biblioteca de ícones para dois desenhos
seria o mesmo erro que o ADR-007 evita com pacotes.

**Reservado.** `--class-brilliant` (azul mais vivo) e o glifo `‼` já estão
decididos, mas `Brilliant` ainda não existe como categoria — é o item 3 da fatia
B da M7. Quando a regra entrar, a aparência dela já está pronta.

## ADR-029 — `Brilliant` é material entregue, medido depois da melhor resposta do adversário

**Contexto.** `Brilliant` é a última categoria da fatia B. Diferente das outras,
ela não sai da avaliação: a engine **já embutiu a compensação** do sacrifício no
número, então um sacrifício são mede quase zero de perda e fica
indistinguível de um lance tranquilo. Era por isso que ela dependia de
"heurística, não só CPL".

**Decisão.** Material vira uma contagem à parte, em `sacrifice.ts`:
`sacrificedCp` compara o saldo material antes do lance com o saldo **depois da
melhor resposta do adversário**, e `classifyMove` chama de `brilliant` o lance
que satisfaz as quatro condições juntas — entregou mais que um peão
(`sacrificeCp`, 150), continua sendo dos bons (CPL dentro de `excellentCpl`), a
posição se sustenta depois (pelo menos equilíbrio para quem jogou) e a partida
ainda não estava ganha (`decisiveCp`, o mesmo do `missed-win`).

**Por que incluir a resposta do adversário.** No instante do sacrifício a peça
ainda está no tabuleiro e o saldo não mudou; a entrega só aparece quando o outro
aceita. A resposta usada é a melhor do adversário, que o review já tem de graça:
é o `bestMove` da posição que o lance criou.

**Por que uma resposta só, e não a melhor das três linhas.** Se a engine prefere
**recusar** o sacrifício, o saldo não cai e o lance não recebe o rótulo. É
conservador de propósito: sacrifício recusado continua sendo um ótimo lance (e
sai como `best` ou `great`), e conceder `brilliant` sem a entrega no tabuleiro
seria rótulo de graça. Falso negativo aqui é barato; falso positivo gasta a
moeda mais rara do review.

**O saldo é líquido.** Na armadilha do Legal, `Nxe5` ganha um peão antes de
entregar a dama: o medido são 800, não 900. Contar a peça inteira ignoraria o
que o próprio sacrifício capturou.

**Posição que não carrega devolve `null`, não exceção.** O material é um detalhe
do rótulo, não o review: FEN que o chess.js recusa vira lance sem `brilliant`,
e não uma tela quebrada.

## ADR-030 — `go depth` e `go movetime` podem conviver no mesmo pedido

**Contexto.** `ANALYSIS_DEPTH` fixo em 12 era conservador demais, e testar 17 e
22 sem outro limite expôs o problema: o WASM single-thread (ADR-002) levava de
2 a 10s por posição em 22, inviável para uma partida inteira. O chess.com
mostra exatamente essa troca na própria tela de configuração — profundidade
alvo com um "Tempo Máximo" de 5s — então o problema não era a profundidade em
si, era não ter um teto.

**Decisão.** `BestMoveRequest.depth` e `BestMoveRequest.movetimeMs` deixam de
ser mutuamente exclusivos no adaptador WASM: `buildGoCommand` manda os dois ao
Stockfish (`go depth X movetime Y`), que já sabe parar no primeiro limite que
bater — nenhum protocolo novo, só parar de descartar um dos dois campos. O
review passa a pedir `depth: 22, movetimeMs: 5_000`: mira a mesma profundidade
que o chess.com anuncia, com o mesmo teto de tempo que ele expõe.

**Por que não voltar para profundidade sozinha.** Profundidade sem teto deixa
uma posição complexa travar a análise inteira; tempo sozinho (como os níveis de
jogo contra o computador usam, ADR-016) mede posições com esforços diferentes,
o que o CPL não pode tolerar (ADR-020). Os dois juntos dão o melhor dos dois:
a régua é a mesma profundidade sempre que a posição permite, e o teto só entra
quando ela não permite.

**`searchRequestFor` (níveis de jogo) continua exclusivo.** Útil só para a
análise, que já manda os dois campos à mão; o enfraquecimento por profundidade
(ADR-016) continua querendo exatamente um limite — somar um teto de tempo ali
cortaria a busca antes de produzir o erro típico que aquele nível simula.

## ADR-031 — A posição em análise atualiza a cada avanço do aprofundamento iterativo, não só no fim da busca

**Contexto.** Com o teto de 5s da ADR-030, cada posição ainda espera o teto
inteiro quando é complexa — e nesse intervalo a tela ficava parada. O
chess.com não tem esse problema porque não espera: repinta a avaliação e os
três melhores lances a cada linha `info depth N ...` que chega durante a busca
(o Stockfish já manda isso por natureza do aprofundamento iterativo — a cada
profundidade nova, uma leitura completa da posição, cada vez mais confiável).
O resultado final não muda; só a percepção de espera.

**Decisão.** `BestMoveRequest` ganha `onUpdate`, chamado pelo adaptador WASM a
cada iteração **fechada** — todas as linhas do MultiPV na mesma profundidade. No
`useGameReview` essa leitura vive num estado próprio (`preview`), separado das
análises concluídas: assim uma busca interrompida nunca passa por definitiva, e
as médias da partida não oscilam. Se o teto de tempo corta uma iteração no meio,
vale a última que fechou.

**A posição na tela vem primeiro.** Só transmitir não bastou: em ordem de
partida, o lance exibido esperava até 5s por cada posição pendente antes dele.
`nextPositionToAnalyze` escolhe a exibida, depois a anterior a ela (necessária
para classificar o lance), depois o resto. Por isso as análises podem ter
buracos.

**Uma engine por montagem.** Criar um worker a cada lance recarregava o WASM, e
a busca antiga seguia até o teto disputando CPU. Agora a engine é reaproveitada
e recebe `stop` — muda o "nenhum segundo motor vivo entre os lances" da
ADR-027: ele fica vivo, mas ocioso.

**Por que `bestMove` da atualização parcial é só aproximação.** O UCI só
confirma o `bestmove` real na última linha da busca; antes disso,
`buildPartialResult` usa o lance da linha 1 do MultiPV como palpite — quase
sempre bate com o final, mas pode mudar entre uma profundidade e a próxima.
É exatamente o "tremor até estabilizar" que o chess.com também mostra, não um
bug.

**Por que profundidade mínima, e não throttle.** As primeiras profundidades
chegam juntas em dezenas de milissegundos e são ruído. Descartar o que é mais
raso que 8 (`PREVIEW_MIN_DEPTH`) elimina a rajada sem temporizador.

## ADR-032 — Passada rápida para a partida, análise funda só na posição da tela

**Contexto.** Com 22 ou 5s em **todas** as posições (ADR-030), revisar 40 lances
de cada lado levava até 7 minutos. O chess.com separa os dois trabalhos na
própria configuração: "Revisão da Partida" (~1s) e "Análise" (máximo de 5s).

**Decisão.** Duas buscas com papéis distintos. A **rápida** (`REVIEW_DEPTH`, 12)
cobre a partida inteira e alimenta gráfico, CPL, classificação e precisão. A
**funda** (`ANALYSIS_DEPTH` ou o teto) roda só na posição exibida, depois da
rápida, e alimenta placar, seta e as três linhas. Navegar troca o alvo e
interrompe a anterior; o que já foi aprofundado fica guardado.

**Por que a funda não corrige a classificação.** O CPL compara duas posições: se
uma está em 12 e a outra em 20, a diferença mede o esforço, não o lance, e o selo
mudaria conforme o jogador navegasse. O preço é que o selo pode, às vezes,
discordar do placar da análise funda.

**Fora do `status`.** A análise funda não conta como "analisando": ela recomeça a
cada navegação, e o botão do painel piscaria junto.

## ADR-033 — O lance é classificado pela chance de vitória que perdeu, e a precisão da partida usa a fórmula do Lichess

**Contexto.** Uma partida de 128 lances importada do chess.com deu 21
imprecisões aqui e 5 lá, 10 lances decisivos contra 3, e precisão de 89,8/91,9
contra 82,0/87,4. Os limiares eram em centipeão (20/50/100/250), que não é
linear: com a partida em -700, perder 60 cp muda 1% do resultado e virava
imprecisão. A ADR-020 já usava chance de vitória na precisão pelo mesmo motivo;
o rótulo tinha ficado para trás.

**Decisão.**

- **Rótulo:** cortes de 2/5/10/20 pontos percentuais de chance de vitória
  perdida, os que o chess.com publica para o modelo de pontos esperados.
- **`great`:** o gap até a segunda linha também passa a ser em chance de vitória
  (5 pontos), e a posição não pode estar perdida depois do lance. Revê a ADR-026.
- **`missed-win`:** só no lugar de `blunder`. Cruzar +500 com quase toda a
  vantagem intacta não é vitória jogada fora.
- **Precisão da partida:** média entre a ponderada pela volatilidade e a
  harmônica, a fórmula do Lichess, no lugar da média simples, que diluía o erro
  nos lances fáceis de uma partida já decidida.

**Medição.** Precisão contra os 12 valores oficiais de 6 partidas (a API pública
do chess.com devolve `accuracies` junto do PGN): erro médio de 11,5 para 3,0
pontos, sem ajustar parâmetro. Rótulos contra os lances marcados no gráfico do
chess.com em uma partida: 8 de 11 iguais. Os 8 viraram teste.

**Por que não aumentar a profundidade.** Medido em 12, 14 e 16: os lances
críticos recebem praticamente os mesmos números, e 16 custa cerca de 10 vezes
mais tempo. A régua era o problema, não a busca.

**Limites.** Os rótulos foram conferidos em uma partida só, e o `greatGapDrop`
saiu dela. O chess.com ajusta a curva pelo rating do jogador; aqui ela é fixa.

## ADR-034 — O gráfico e a barra de vantagem mostram chance de vitória, e o gráfico marca os lances que decidiram

**Contexto.** Com a escala linear em centipeões até ±10 peões, uma partida em
-5 aparecia a um quarto da altura, longe de decidida, e o gráfico discordava do
rótulo, que desde a ADR-033 é medido em chance de vitória.

**Decisão.** A altura do gráfico e a fatia da barra são a chance de vitória das
brancas (`evalBarWhiteShare`, única conversão para os dois). Só mate encosta na
borda. O gráfico vira área preenchida, com um ponto na cor do selo nos lances
brilhantes, decisivos, erros, chances perdidas e erros graves; imprecisão fica
de fora, como no chess.com.

**Medição.** Na partida de calibração, a distância média até o gráfico do
chess.com caiu de 8,4% para 2,4% da altura.

**Descartado.** Linear com teto em ±4 peões, que é o que o chess.com parece
usar: chega mais perto (0,9%), mas vira uma reta quando a partida passa do teto,
e seria uma segunda régua ao lado da dos rótulos.

## ADR-035 — O resumo do lance desenha a seta do lance sob o mouse, mesmo na posição posterior

**Contexto.** O resumo diz "♜e8 era melhor", mas achar a torre e a casa ficava
por conta do leitor. O ADR-021 tinha descartado desenhar a alternativa sobre a
posição posterior ao lance.

**Decisão.** Passar o mouse no selo ou na frase de uma das linhas do resumo
desenha a seta daquele lance, no lugar da seta atual, e tirar o mouse a
devolve. Vale para o lance jogado e para o melhor. A seta fixa continua sendo a
do melhor lance na posição exibida: o ADR-021 segue valendo para ela.

**Justificativa.** A objeção do ADR-021 era a seta sem contexto. Aqui quem lê
acabou de apontar para o nome do lance, e ela some com o mouse. O caso ruim
também é menor do que parecia: a origem só fica vazia quando o melhor lance era
da **mesma peça** que foi jogada.

**Descartado.** Voltar o tabuleiro um lance durante o hover: as peças ficariam
no lugar certo, mas o tabuleiro inteiro animaria a cada passada do mouse.

## ADR-036 — O coach explica lendo as linhas da análise, e cala quando não acha motivo concreto

**Contexto.** O review diz que um lance é um erro e mostra a linha da engine,
mas ligar os dois ("ah, o cavalo ficou solto") fica por conta de quem lê. O
plano previa um pacote próprio, seis detectores táticos, heurísticas
estratégicas e uma tela de relatório.

**Decisão.** `coach.ts`, ao lado do review no `web`, compara duas linhas que a
passada rápida já calculou: a que segue o lance jogado e a do melhor lance. Mate
e afogamento vêm primeiro; depois, a captura que mais rende, contando só o
material que **não volta até o fim da linha**. Garfo é o nome dado ao lance que preparou essa captura, quando
ele atacava dois alvos. Só é culpa do lance o que o melhor lance evitaria. Sem
motivo concreto, não há frase.

**Justificativa.** Procurar padrão na posição ("há uma peça atacada") acusa
ameaça que não funciona. Partir do material que de fato cai na linha da engine
garante que a frase descreve algo que acontece. Fica no `web` pela mesma razão
da classificação (ADR-020).

**Limite aceito.** Erro posicional fica sem explicação, e a frase é tão boa
quanto a profundidade da passada rápida.

**Descartado.** Frase genérica para erro sem motivo encontrado ("havia um lance
melhor"): o selo já diz isso, e ela ensinaria a ignorar as outras.

## ADR-037 — Partida importada é salva, e o cabeçalho do PGN só decide o que o tabuleiro não mostra

**Contexto.** A tela carregava o PGN sem salvá-lo, e a API salvava descartando o
cabeçalho: abandono e queda de bandeira viravam partida em andamento, e a lista
de partidas não dizia quem jogou.

**Decisão.** Importar abre uma partida nova no servidor, como "Novo jogo". Nomes
vão para `white_name` e `black_name`, opcionais. O `Result` do cabeçalho
só vale quando a posição não tem desfecho próprio; nesse caso a partida fica
`finished` com `result_reason` nulo, e o tabuleiro não aceita lance.

**Justificativa.** Motivo nulo é o que se sabe de fato: o `Termination` é texto
livre, em cada site de um jeito. Os nomes pediam migration porque é na lista de
partidas salvas que eles fazem falta, e ali só existe o que o banco guarda.

**Consequência.** Abrir uma partida desliga a anterior antes da requisição, e não
quando ela responde. O intervalo levava o tabuleiro novo para a partida antiga.

O relógio (`[%clk]`) passou a ser guardado na ADR-043.

## ADR-038 — A linha alternativa é um ramo linear, à parte da partida e sem classificação

**Contexto.** No review faltava jogar outro lance e ver como teria sido (M11).

**Decisão.** Um ramo só, linear e em memória, preso ao histórico e ao ply de
onde saiu. A partida (`useChessGame`) não é tocada. Ele começa pelo tabuleiro,
numa posição passada ou numa partida encerrada, ou pelo botão de um candidato;
no fim de uma partida em andamento o lance no tabuleiro continua sendo de
verdade. A posição do ramo tem engine própria e cache por FEN.

**Justificativa.** Ramo dentro do histórico misturaria o que se salva com o que
só se olha. A engine separada evita reescrever o laço do review, que já decide
entre passada rápida e análise funda.

**Consequência.** Navegar pela partida ou trocar de aba descarta o ramo. Um
lance diferente no meio dele descarta o que vinha depois.

**Limite aceito.** Um segundo worker do Stockfish na memória enquanto a aba
viver, e nenhum selo nos lances do ramo.

**Descartado.** Árvore com vários ramos e variantes na lista de lances, e
persistir variantes: esperam o uso pedir.

## ADR-039 — Conta por e-mail e senha, com sessão guardada no banco

**Contexto.** O `x-player-id` da ADR-011 identificava sem autenticar: quem
soubesse o UUID de outro lia e alterava as partidas dele. A M9 também precisa
que o histórico pertença a alguém, e não a um `localStorage`.

**Decisão.** Conta com e-mail e senha (scrypt do próprio Node). O login cria um
token aleatório, entregue em cookie `httpOnly` `SameSite=Lax`; a tabela
`sessions` guarda o SHA-256 dele, com validade de 30 dias. Todas as rotas de
partida exigem sessão. Sem conta o tabuleiro continua jogável, só não salva.

No registro, o navegador manda o antigo `x-player-id` uma última vez: se for de
um jogador ainda sem conta, é ele que ganha a credencial, e as partidas vão
junto.

**Por que não cookie assinado.** Era o plano original, mas exige um segredo no
deploy: com o repositório público não há default seguro, e gerar um no boot
derrubaria as sessões a cada atualização. A tabela custa uma consulta por
requisição, não pede configuração e faz o logout revogar de verdade.

**Limites aceitos.** Sem verificação de e-mail, recuperação de senha ou limite
de tentativas de login. O cookie só é `Secure` quando a requisição chega por
HTTPS, então na rede local em HTTP a senha e a sessão trafegam abertas. Só o
navegador em que a conta é criada leva as partidas anônimas. O registro é
aberto a quem alcançar a API, e quem souber um UUID anônimo ainda sem conta
pode adotá-lo, o que já era verdade antes.

**Descartado.** OAuth, `@fastify/cookie` e biblioteca de autenticação: um cookie
e um hash cabem no que o Node já traz.

## ADR-040 — O coach explica todo lance, e sem motivo concreto diz só o que a avaliação mostra

**Contexto.** Com o ADR-036, o coach só falava de lance ruim com motivo tático.
No uso, o silêncio na maioria dos lances fazia o coach parecer vazio.

**Decisão.** Todo lance analisado ganha um motivo e, quando há contraste, uma
segunda frase: o que o melhor lance fazia, ou o que a segunda opção perdia. Sem
nada concreto, a frase descreve a mudança na avaliação ("passa de uma vantagem
para a posição equilibrada"), sem apontar causa. Substitui o "sem motivo, não
há frase" do ADR-036.

**Justificativa.** O selo já diz bom ou ruim; a segunda frase ensina o que
procurar. O que continua valendo do ADR-036 é não inventar motivo: tudo sai das
linhas da engine ou de fato visível no tabuleiro.

**Limite aceito.** "Tira do ataque" e "defende" são geometria: ignoram cravada e
a troca completa na casa.

## ADR-041 — Tática só explica material que a linha confirma, e posição só quando separa o lance do melhor

**Contexto.** Cravada, raio X e peça presa saíam como "Permite X, e depois Y
ganha". Erro sem material saía como "Piora a posição".

**Decisão.** `tactics.ts` reconhece a tática por geometria, mas num lance ruim
ela só é citada se preparou uma captura que a linha da engine mostra.
`positional.ts` lista fatos sobre abertura, rei, peões e final; um defeito só
explica o lance ruim se o melhor lance não o tivesse. Ataque, defesa e peça
salva passam a ignorar atacante e defensor cravados. A lista de piores lances
por CPL virou a de momentos-chave, em ordem, com o motivo de cada um.

**Justificativa.** Cravada que não rende nada e peão isolado que o melhor lance
também deixaria não são o motivo do erro.

**Limite aceito.** Num lance bom, cravada, raio X e descoberto são citados pela
geometria, sem a linha confirmar ganho. A troca completa na casa não é contada.

## ADR-042 — Categorias do chess.com, com "forçado" a mais

**Contexto.** Uma troca de peões no centro saía como brilhante: a conta de
material parava na resposta imediata, sem a recaptura de uma troca pendente.

**Decisão.** Os rótulos seguem os do chess.com. Brilhante passa a exigir uma
peça deixada para o adversário tomar, e não saldo de material. "Miss" (chance
perdida) é devolver o erro do adversário, ou jogar fora uma posição ganha sem
ficar pior; caindo abaixo disso é erro grave. "Tricky" (astuto) é lance bom ou
imprecisão com ameaça que o melhor lance não cria e a que só uma resposta
serve. "Forçado" é nosso e permanece.

**Limite aceito.** O chess.com pondera o rating do jogador no "Tricky"; aqui a
dificuldade é medida pela distância entre as duas melhores respostas. Sacrifício
que só aparece dois lances depois não conta.

## ADR-043 — Elo e relógio do PGN são registro, exibidos na barra de cada jogador

**Contexto.** O import guardava os nomes e descartava Elo e `[%clk]`, e a tela
de jogo não dizia quem estava de cada lado.

**Decisão.** `WhiteElo`/`BlackElo` vão para `white_elo`/`black_elo`; o `[%clk]`
usa o `clock_remaining_ms` que já existia, sem criar controle de tempo. Capturas
e vantagem material são calculadas no navegador a partir da posição exibida.
Revê o limite da ADR-037.

O texto do PGN importado fica em `source_pgn`, e a partida salva é remontada a
partir dele: sem isso o export perdia cabeçalhos e relógios depois de um F5.

**Limite aceito.** O Elo ainda não entra na classificação: o chess.com não
publica como o rating altera a curva, e um ajuste nosso precisaria ser calibrado
contra partidas revisadas lá.

## ADR-044 — A análise do navegador é salva como JSON, sem worker

**Contexto.** O review roda na aba (ADR-018) e se perdia no F5.

**Decisão.** A passada rápida (ADR-032) é gravada em `game_analyses`, uma linha
por partida com as posições em `jsonb`, por `GET` e `PUT
/api/v1/games/:id/analysis`. Rótulos, precisão e gráfico continuam derivados no
front, então mudar a classificação não invalida o que está salvo. Uma posição
salva só vale se o ply e o FEN ainda baterem com a partida.

**Descartado.** A M6 inteira (worker, fila, Stockfish nativo) e uma tabela por
lance: só se pagam quando houver consulta agregada no banco.

**Limite aceito.** O servidor valida o formato, não a veracidade: a análise é a
que o navegador do dono mandou. A leitura funda (ADR-030) não é salva.

## ADR-045 — Limite de tentativas de login em memória, por e-mail

**Decisão.** Cinco tentativas por e-mail a cada 15 minutos; acertar zera. Fica
em memória porque há uma API só, sem dependência nova.

**Por que não por IP.** Atrás do Traefik e do nginx o IP vem de
`X-Forwarded-For`, que o cliente forja quando a API está exposta sem proxy.

**Limites aceitos.** Quem sabe o e-mail consegue bloquear o dono por 15 minutos;
reiniciar a API zera a contagem.

**HTTPS continua de fora.** O homelab serve HTTP na LAN por decisão própria
(`home.arpa` não recebe certificado público). O cookie já sai `Secure` quando a
requisição chega por HTTPS; antes de expor fora da LAN, o TLS entra no proxy.

## ADR-046 — O perfil é montado no front; o banco guarda só a precisão

**Decisão.** Conta e estatísticas viraram uma tela (`#/perfil`), calculada a
partir da listagem de partidas. A única coisa nova no banco é
`game_analyses.accuracy`: o front manda a precisão de cada lado quando a análise
cobre a partida toda, e a listagem a devolve. A origem (Chess.com, Lichess) sai
do cabeçalho do PGN, sem coluna. Os gráficos são SVG e CSS, sem biblioteca.

**Descartado.** Calcular a precisão no servidor (duplicaria a regra do front) e
baixar a análise inteira de cada partida para listar.

**Limite aceito.** Análise salva antes desta mudança só ganha precisão quando a
partida é reaberta. Mudar a fórmula da precisão também.

## ADR-047 — A partida decide se libera review e desfazer, e só o botão a substitui

**Contexto.** Trocar modo, lado ou tempo reiniciava a partida na hora, e o
review ficava disponível no meio de uma partida de verdade.

**Decisão.** A aba "Novo jogo" edita um rascunho; "Começar partida" o aplica.
Duas opções da partida, `liveReview` e `allowUndo`, ficam no navegador
(`chesslab.gameRules` para a partida em curso, separado das preferências).
Com o review bloqueado somem a aba, a avaliação da barra, a seta, os selos e a
análise ao vivo, até a partida terminar. PGN importado libera os dois.

**Descartado.** Gravar as opções no servidor: migration e endpoint para uma
regra que só a tela aplica.

**Limite aceito.** Outro navegador não herda as opções. Uma partida largada sem
desistir nunca libera o review.

**Desistência.** `POST /games/:id/resign` encerra a partida com `result` e sem
`resultReason`, como um PGN com resultado declarado. Gravar o motivo pediria
migration só para mudar o texto do histórico. Desistência feita offline não é
reenviada: depois do F5 a partida volta em andamento.

## ADR-048 — As contagens de classificação vão junto da precisão

**Decisão.** O perfil mostra os lances por classificação e os erros por partida.
O front grava as contagens de cada lado em `game_analyses.accuracy`, o mesmo
JSON da precisão (ADR-046), e o perfil soma o lado do dono. Sem migration nem
endpoint novo. A análise é regravada quando a base de aberturas termina de
carregar, senão os lances de teoria entrariam na categoria errada.

**Descartado.** Baixar as análises inteiras para classificar no perfil, e uma
tabela por lance (só se paga com a M6).

**Limite aceito.** Análise salva antes disto só entra quando a partida é
reaberta, e o mesmo vale se os limiares de classificação mudarem. Erro por tipo
de lance (garfo, peça sem defesa) não é salvo.

## Decisões pendentes

Registradas aqui para não serem redescobertas depois.

### Engine nativa (M6)

Decidido e entregue: adaptador **WASM no navegador** (M2) e enfraquecimento por
`UCI_LimitStrength` + `UCI_Elo` com limites lidos da própria engine (ADR-016).

Pendente: o adaptador de **processo nativo via stdio** para o Analysis Worker
(agora na M6, ver ADR-018),
onde desempenho importa. O parser UCI puro já é compartilhado e testado, então
o adaptador novo não reescreve essa parte. A imagem Docker usa `node:24-slim`
(Debian) em vez de Alpine justamente para evitar problemas de musl quando o
binário nativo do Stockfish entrar.

### Versão do TypeScript

O projeto está em TypeScript 6.x e **não** na 7.x, porque `typescript-eslint`
ainda recusa explicitamente a 7.0. Revisar quando houver suporte.
