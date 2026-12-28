# BeChess — Decisões

O **porquê** do que não é óbvio no código. O estado e o roadmap estão no
[`PLAN.md`](./PLAN.md).

Cada entrada descreve o que vale **hoje**. Decisão revertida é reescrita ou
removida (o histórico está no git). Os números são citados em comentários do
código, por isso não são renumerados; há buracos de propósito.

---

# Base

## ADR-001 — Pacotes internos são fonte TypeScript, sem build step

`packages/*` apontam `exports` para `src/index.ts`. A API roda via `tsx`, o web
via Vite e os tipos são checados por um `tsc --noEmit` na raiz. O build existe só
na fronteira do deploy (ADR-023).

## ADR-002 — As regras do xadrez ficam atrás de interface própria

Só `chess-core` importa `chess.js`, e nenhum tipo da biblioteca aparece na API
pública. O adaptador normaliza o que ela faz diferente: lance ilegal devolve
`null` em vez de lançar, promoção sem peça é recusada (a UI pergunta) e o empate
tem motivo específico.

## ADR-004 — O jogo funciona sem a API

Sem servidor ou sem conta, o tabuleiro continua jogável e nada é salvo. A exceção
é a partida com relógio (ADR-017). `buildApp()` separado do `listen()` é o que
permite testar por `inject()`.

## ADR-007 — Fronteiras entre pacotes

`chess-core` conhece regras (FEN, UCI, SAN, fim de partida). `game-domain`
conhece partida, jogador e transições, sem banco nem HTTP. SQL só em `database`.
Pacote novo só quando existir código com um segundo consumidor; a mesma régua
vale para feature que pede migration, endpoint e módulo para um ganho que o front
resolve.

## ADR-008 — Lógica de UI vira módulo puro testado em Node

Sem `jsdom`, Testing Library ou Playwright: interação com a tela é verificação
manual do Felippe. Tudo que puder ser julgado por código sai do React.

## ADR-009 — `ChessGame` é mutável; o React guarda dados derivados

A instância vive num `useRef`. Toda operação mutante **precisa** chamar `sync()`,
senão a tela não atualiza e a falha é silenciosa. Para olhar outra posição, cria-se
uma partida descartável pelo FEN.

## ADR-010 — Compose valida a topologia; `pnpm dev` é o ciclo diário

`postgres`, `api` e `web` (nginx servindo o build e fazendo proxy de `/api/`). A
base não publica portas; o `override` publica, porque o Compose não permite
remover porta por override. No `pnpm dev` a API usa a 3100, porque a 3000 costuma
estar ocupada.

Armadilha: o `try_files ... /index.html` do nginx devolve `index.html` com status
200 para asset ausente. Todo `fetch` de arquivo estático valida o conteúdo, não o
`response.ok`.

## ADR-015 — Navegação por hash, sem router

Um módulo pequeno sobre `hashchange`. Trocar por um router fica contido nele se as
telas passarem a ter muito estado próprio.

`#/` é a home. A partida salva no tabuleiro tem endereço, `#/partida/<id>`;
`#/partida` retoma a ativa, e é onde se joga sem conta. A online segue em
`#/jogo/<id>`: abrir o id dela em `#/partida` redireciona.

---

# Partidas e servidor

## ADR-012 — O servidor é a autoridade sobre a legalidade

Todo lance é validado com `chess-core` a partir dos lances persistidos.
`game_moves` é a fonte de verdade, protegida por `(game_id, ply)` único; o FEN em
`games` é cache.

## ADR-013 — Partida contra o computador é uma partida comum

Uma tabela `games` com `opponent_type` e colunas de engine anuláveis. A coerência
entre elas é invariante do `game-domain`.

## ADR-014 — Endpoints são testados com repositório em memória

`GameRepository` tem a versão Drizzle e a em memória, cobertas pela **mesma**
suíte de contrato. A Drizzle só roda com `DATABASE_TEST_URL`. Comportamento novo
entra na suíte de contrato: foi ela que revelou que o Drizzle embrulha o SQLSTATE
em `cause`.

## ADR-017 — O servidor é a autoridade sobre o tempo

O relógio vive em `games` e usa a hora do servidor; o cliente só interpola para
exibir. Não há timer no servidor: a bandeira é avaliada quando um lance chega ou
quando um cliente a reivindica em `POST /games/:id/timeout`. Assim o único estado
está no Postgres e a lógica é pura, recebendo `now`.

O relógio começa no primeiro lance. Partida cronometrada não joga offline: subir
lances em lote debitaria a espera de quem jogou dentro do tempo.

## ADR-037 — Importação de PGN é salva como partida

Abre uma partida nova. Nomes, Elo e `[%clk]` do cabeçalho são guardados, e o texto
original fica em `source_pgn` para o export não perder nada. `Result` só vale se
a posição não tiver desfecho próprio, e aí `result_reason` fica nulo (ADR-043, no
mesmo tema, foi incorporado aqui). A origem (Chess.com, Lichess) sai do
cabeçalho, sem coluna.

Do chess.com, o navegador lê a API pública (sem chave, CORS aberto) e manda cada
PGN por essa mesma importação, mês a mês. Repetida é a de mesmo `[Link]`. O nome
declarado em `importNames` é o grafado no PGN, porque a comparação é exata.
Sincronização no servidor exigiria migration e endpoint.

## ADR-039 — Conta por e-mail e senha, sessão no banco

Senha com scrypt do Node; token aleatório em cookie `httpOnly` `SameSite=Lax`, e a
tabela `sessions` guarda o SHA-256 dele por 30 dias. Cookie assinado exigiria um
segredo no deploy de um repositório público. O registro adota as partidas
anônimas do navegador (`x-player-id`, o antigo ADR-011, que hoje não identifica
ninguém). O cookie só é `Secure` se a requisição chegar por HTTPS.

## ADR-045 — Limite de login em memória, por e-mail

Cinco tentativas a cada 15 minutos. Não é por IP porque `X-Forwarded-For` é
forjável sem proxy confiável. Aceito: dá para bloquear o e-mail de alguém, e
reiniciar a API zera.

## ADR-047 — A partida decide se libera review e desfazer

A aba "Novo jogo" edita um rascunho que só o botão aplica. `liveReview` e
`allowUndo` ficam no navegador. Partida online não tem nenhum dos dois.

## ADR-023 — A imagem da API roda um bundle

O esbuild gera `server.mjs` e `migrate.mjs`; o runtime não tem pnpm,
`node_modules` nem TypeScript. `.mjs` porque a imagem não tem `package.json`, e o
`build.mjs` injeta um `require` real, sem o qual o Fastify morre no boot. A versão
do `/health` vem de `API_VERSION`.

---

# Engine e review

## ADR-005 — Avaliação sempre do ponto de vista das brancas

A troca de perspectiva acontece só na classificação e na exibição. Assim o
"depois" de um ply é o "antes" do seguinte, com o mesmo número.

## ADR-006 — Uma busca por posição

N lances são N+1 posições, e os três melhores lances saem do MultiPV da mesma
busca (antigo ADR-025). Linhas de profundidade menor que a das demais são
descartadas.

## ADR-049 — A análise é sempre do navegador

Cada jogador roda o review no próprio navegador e o front manda o resultado para
a API salvar. O servidor não roda engine. Os módulos do review ficam em
`apps/web`.

## ADR-044 — A análise é salva como JSON

Uma linha em `game_analyses`, com as posições em `jsonb`. Rótulos e gráfico são
derivados no front, então mudar a classificação não invalida o salvo. Uma posição
só vale se ply e FEN ainda baterem. Precisão e contagens por lado vão no mesmo
registro para o perfil somar sem baixar análises (antigos ADR-046 e 048). O
servidor valida o formato, **não a veracidade**: esses números não podem decidir
rating nem ranking. É uma análise por jogador (ADR-052).

## ADR-016 — Abaixo do mínimo de `UCI_Elo`, limita-se a profundidade

O Stockfish não aceita menos que ~1320. Os dois degraus mais fracos usam
`go depth 1/2`, que reproduz o erro de iniciante. Os Elos deles não são
calibrados.

## ADR-030, ADR-031 e ADR-032 — Passada rápida na partida, leitura funda na tela

- A partida inteira é analisada em profundidade 12; ela alimenta gráfico,
  classificação e precisão.
- Só a posição exibida é aprofundada (22, com teto de 5 s: `go depth` e
  `movetime` juntos). Ela **não** corrige a classificação, para o selo não mudar
  conforme a navegação.
- A tela atualiza a cada iteração completa a partir da profundidade 8. Essa
  leitura parcial fica separada das análises concluídas.
- Na passada rápida, a memória da engine é limpa (`ucinewgame`) antes de cada
  posição. Sem isso o resultado dependia da ordem da análise, e dois jogadores
  viam rótulos diferentes em 20–36% dos lances da mesma partida. Custa de 5% a
  28% de tempo. A leitura funda não limpa: ela não gera rótulo.
- A posição exibida é analisada primeiro, por isso há buracos. A engine é
  reaproveitada e recebe `stop`.

## ADR-027 — Review ao vivo é o mesmo `start()`, chamado por um efeito

`shouldAutoAnalyze` é puro porque, errado, cria laço: não dispara em `failed` nem
depois de "Interromper". Ao vivo, o painel mantém o conteúdo do lance anterior até
o novo chegar, para não piscar. Desligado por padrão.

## ADR-033 — Classificação por chance de vitória perdida

Cortes de 2/5/10/20 pontos (os publicados pelo chess.com); a precisão usa a
fórmula do Lichess. Centipeão não é linear: calibrado contra partidas revisadas no
chess.com, e os casos viraram teste. Profundidade maior quase não muda os números.

## ADR-042 — Categorias do chess.com, mais "forçado"

Brilhante exige peça deixada para o adversário tomar, não só saldo de material.
"Great" é o melhor lance quando a segunda linha perde bem mais. "Miss" é devolver
o erro do adversário ou desperdiçar posição ganha sem ficar pior. "Tricky" é lance
com ameaça a que só uma resposta serve. O Elo não entra na curva.

## ADR-024 — Aberturas: dataset CC0 do Lichess, indexado por posição

Gerado por script e versionado em `public/openings.json`, fora do bundle. A chave
é a EPD, o que resolve transposições. Saiu da teoria, não volta; o nome da
abertura continua.

## ADR-034 — Gráfico e barra mostram chance de vitória

A mesma régua dos rótulos. Só mate encosta na borda.

## ADR-021 e ADR-035 — Setas no tabuleiro

A seta fixa é o melhor lance **na posição exibida** (a alternativa ao lance
anterior apontaria casas que já mudaram). No hover do resumo, desenha-se o lance
apontado. O `squareRenderer` substitui a casa inteira, então precisa reaplicar os
`squareStyles`.

## ADR-022 — A análise toma as duas colunas, sem mover o tabuleiro

Sobra largura e falta altura. A análise ocupa o espaço da lateral e do resto à
direita, em abas que dependem do modo (ADR-058), com
o cabeçalho dentro dela: acima do tabuleiro ele custaria altura. O tamanho do
tabuleiro sai das mesmas variáveis com ou sem análise, então nada se move ao
abri-la.

## ADR-036, ADR-040 e ADR-041 — O coach não inventa motivo

Explica todo lance comparando a linha jogada com a melhor. Tática só explica um
erro se a linha da engine mostrar o material caindo; defeito posicional só se o
melhor lance não o tivesse. Sem causa concreta, diz apenas como a avaliação mudou.
LLM, se um dia entrar, só redige.

## ADR-058 — Modo Mentor: outra leitura da mesma análise

Clássico e Mentor leem as mesmas posições salvas. Trocar de modo só troca rótulos
e painéis: a engine não roda e nada novo é gravado (ADR-044). Perfil, estudos e
estatísticas continuam no Clássico, que é o que o resumo salvo conta.

- Cinco categorias: Lendário (brilhante), Excelente ("great"), Sólido, Deslize e
  Desastre. Melhor lance e teoria continuam com o rótulo e o ícone do Clássico: se
  virassem Sólido, a lista esconderia que a pessoa acertou ou seguiu a abertura.
  Forçado, astuto e imprecisão leve são Sólidos.
- Deslize é perder mais de 10 pontos de chance de vitória ou uma peça leve;
  Desastre, mais de 20. Perder dama ou torre, ou permitir mate, é **sempre**
  Desastre, mesmo com a partida decidida: ali a chance de vitória quase não muda e
  esconderia o erro que mais ensina. A avaliação precisa cair junto, para
  sacrifício não contar.
- Devolver o presente do adversário é só Deslize. A melhor jogada nunca é culpada.
- O Mentor não mostra gráfico, precisão nem centipeões. A barra de vantagem fica,
  sem número.
- O padrão se escolhe no perfil e fica na conta, com cópia no navegador para quem
  sai ou joga sem conta; sem escolha, é Mentor. A chave no cabeçalho da análise vale
  só para aquela partida.

## ADR-059 — Etiquetas dizem o que o lance fez, e na dúvida se calam

`insights.ts` junta os detectores do coach em etiquetas, iguais nos dois modos e
também derivadas na tela. Peça atacada só pela geometria era alarme falso em 72%
dos lances apontados: perda de material exige a linha da engine e a avaliação
concordando, e defeito posicional só aparece em lance ruim, que o melhor não teria
e que não derrubou a partida. Bateria, desvio, sobrecarga, casa forte e espaço
ficaram de fora por falta de detector confiável.

O tabuleiro contorna as casas de que a etiqueta fala, com a seta do lance que
explica a ameaça. Só entra o que vale na posição da tela: chance perdida fala da
anterior e não tem destaque.

A aba Aprendizado soma as etiquetas de uma partida e um lado. O corriqueiro exige
duas ocorrências; erro concreto entra com uma.

"Seus padrões", em Estudos, soma as últimas 20 partidas analisadas. A contagem por
etiqueta vai no resumo da análise (ADR-044), e é por partidas, não por lances: dez
descuidos num dia ruim não são um hábito. Análise anterior às etiquetas é
completada ao abrir Estudos, das posições salvas e sem engine; só a própria é
regravada (ADR-052).

## ADR-038 — Linha alternativa é um ramo linear, em memória

Fora do histórico salvo, sem classificação, com engine própria e cache por FEN.
Navegar pela partida descarta o ramo.

---

# Multiplayer e nuvem

## ADR-050 — Multiplayer numa VM só

Uma API só. Lances vão por `POST`; o servidor avisa os participantes por **SSE**,
com os assinantes em memória, e cada evento traz o estado inteiro. O Postgres é a
fonte de verdade: reconectar é recarregar, e restart não perde nada. Sem Redis,
fila ou WebSocket até haver necessidade medida.

Partida online é `opponent_type = 'online'` com `opponent_id`; `player_color` é a
cor de quem criou, e a API devolve a cor do ponto de vista de quem pede. Como dois
clientes escrevem, toda escrita é condicional à posição lida: lance e desistência
simultâneos não reabrem partida encerrada.

## ADR-051 — Deploy público em VM na nuvem

O homelab não será exposto. O alvo é uma VM pequena, possivelmente ARM: imagens
construídas fora dela (GitHub Actions, por tag), HTTPS no Caddy, backup fora da
máquina e nenhuma dependência do homelab. Passo a passo em
[`infrastructure/deploy`](./infrastructure/deploy/README.md).

Lá o cadastro exige convite (`REGISTRATION=invite`); o link de uma partida em
espera também vale, para o convidado não precisar de dois. Senha se redefine por
CLI, sem e-mail. Cadastro e convites têm limite por IP, em memória;
`TRUST_PROXY_HOPS` diz quantos proxies são confiáveis.

## ADR-052 — Partidas transparentes, uma análise por jogador

- Quem está logado vê perfis, partidas **encerradas** e análises de todos.
  E-mail é privado. Partida em andamento é só dos participantes, para ninguém
  soprar lances.
- Cada participante salva a própria análise, sem sobrescrever a do outro; as duas
  ficam visíveis. Cada um vê primeiro a sua; sem ela, a do adversário,
  identificada. Rodar a própria é o jeito de contestar.
- Análise de terceiro fica só no navegador dele.
- Importadas também são públicas, distinguidas pela origem. O lado do jogador
  nelas vem de `importNames`, os nomes que ele declara no perfil.
- A importada encerrada com um nome de quem importou de um lado e de outra conta
  do outro conta para as duas (histórico, perfil e confronto). Declarar o nome é o
  aceite: sem pedido de amizade, tabela ou migration. A outra conta só lê, e quem
  já importou a mesma partida vê apenas a própria cópia. O DTO dela traz o
  jogador de cada lado, a não ser que duas contas declarem o mesmo nome.

## ADR-053 — Rating recalculado, nunca gravado

Elo por ritmo, refeito a partir dos resultados das partidas online com relógio,
posição padrão e ao menos dois lances. Não há tabela para dessincronizar, e mudar a
fórmula corrige o passado. O fim da partida é o `updated_at`: nada pode alterá-lo
depois de encerrada. Se o volume pesar, cabe um cache.

## ADR-054 — Estudos usam a análise que já existe

O treino sai das posições já salvas, com a classificação do review. As lições usam
puzzles CC0 do Lichess, gerados por script e versionados em `public/puzzles.json`.
A recomendação soma os tipos de erro que o coach encontrou, guardados no resumo da
análise. No servidor fica só o progresso.

A lista de erros é montada e filtrada no front, com as partidas em páginas: o banco
não sabe o que foi erro (ADR-044). Uma tabela de erros exigiria carga inicial e
reconciliar a cada reanálise; só vale se carregar as páginas ficar lento.

A revisão espaçada usa um intervalo fixo de 7 dias desde a última tentativa, que o
progresso já guarda. Intervalo crescente pediria migration, e revisar os próprios
erros pediria carregar as partidas só para saber o que venceu. O gerador de puzzles
mantém os já versionados: o progresso é gravado pelo id deles.

---

# Interface

## ADR-055 — CSS em camadas e tokens

CSS puro, sem Tailwind nem biblioteca de componentes. O CSS anterior ao redesign
fica inteiro em `styles/legacy.css`, na camada `legacy`, a mais fraca: regra nova
vence sem `!important` nem disputa de especificidade, e cada tela migra sozinha.
Regra substituída sai de `legacy.css`; o arquivo vazio é o fim da migração.
CSS novo mora na pasta da feature e entra na camada `ui`, o que mais de uma tela
usa em `features/ui`. `ui` vence a `legacy` até nas variações contextuais: ao mover uma regra, as variações dela vão
junto. Componente nasce quando o segundo uso aparece.

Cores, raios e fonte moram em `styles/tokens.css`: a paleta só é usada lá, e o
resto pede o papel. Verde é jogar e começar, violeta é o selecionado, azul é o
lance atual. Brancas e pretas (barra, gráfico, capturas) não seguem o tema.

---

## ADR-056 — Menu lateral sempre aberto, menos no celular

No desktop a lateral fica inteira em todas as telas e não recolhe. A largura dela
é paga pela tela de jogo, que reserva **uma** coluna ao lado do tabuleiro em vez de
duas: desde o ADR-022 a análise é uma área só e não precisa da segunda. Abaixo de
uns 1150px de janela o tabuleiro ainda fica menor que antes do redesign.

Até 900px falta espaço: fica só uma barra fina no topo, e o botão dela abre e
recolhe a mesma lateral por cima do conteúdo, sem mover o tabuleiro.

---

## ADR-057 — O produto é BeChess; o banco continua `chesslab`

O nome antigo ficou só nos identificadores do Postgres (usuário, banco e senha
padrão). Renomeá-los não muda nada para quem usa e pede migração manual em cada
instalação, porque o Postgres só os lê ao criar o volume. As chaves do
`localStorage` mudaram, e `renamedKeys.ts` leva o que já estava salvo.

---

## ADR-060 — O pre-move vive só no navegador

O servidor não sabe que ele existe: quando o lance do adversário chega, o front
confere a legalidade e envia um lance comum (ADR-012). Fechar a aba o descarta.
Ele guarda em que ply foi marcado e só sai no seguinte; sem isso, um envio meu que
falhasse devolveria a vez e o pre-move sairia no lugar do lance perdido. Promoção
vira dama.

---

# Pendente

- **TypeScript 6.x:** `typescript-eslint` ainda recusa a 7.
