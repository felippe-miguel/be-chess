# ChessLab — Plano

**Atualizado em:** 2026-12-25

O **porquê** das decisões está no [`ARCHITECTURE.md`](./ARCHITECTURE.md); como
rodar, no [`README.md`](./README.md). Item concluído sai daqui: o contrato passa a
ser o código.

# 1. O que existe

Jogo no navegador (dois no mesmo tabuleiro ou contra o Stockfish), relógio,
partidas salvas, importação e exportação de PGN, contas com sessão, review no
navegador com classificação, coach e linhas alternativas, e perfil com
estatísticas.

# 2. Roadmap

Na ordem de implementação. Cada fatia é entregável e termina com conferência na
tela.

## M12 — Jogar um contra o outro

A fundação: hoje cada partida tem um único dono. Regras em ADR-050 e ADR-052.

**A. Dois jogadores e convite**

- [ ] `games` com jogador de brancas e de pretas (migration das partidas atuais)
- [ ] Criar partida e convidar por link; o convidado entra com a conta dele
- [ ] Cada um só move a própria cor; só participantes leem a partida em andamento
- [ ] Sem desfazer e sem review durante a partida entre jogadores

**B. Ao vivo**

- [ ] SSE com os lances, a entrada do adversário e o fim da partida
- [ ] Reconectar recarrega o estado; aviso de adversário desconectado

**C. Fim de partida**

- [ ] Desistência, empate por acordo e abortar antes do primeiro lance
- [ ] Motivo do fim gravado (`resignation`, `agreement`)
- [ ] Bandeira reivindicada por qualquer participante; material insuficiente para
      mate vira empate
- [ ] Abandono: partida sem relógio parada pode ser encerrada
- [ ] Revanche

**D. Análise por jogador**

- [ ] `game_analyses` passa a ser única por partida **e** jogador
- [ ] Ver as duas análises; sem a própria, aparece a do adversário, identificada

## M13 — Tipos de partida

- [ ] Presets de bullet, blitz e rapid com as variações comuns
- [ ] Custom: tempo, incremento, cor (ou sorteio) e sem relógio
- [ ] Vale para convite e para partida contra o computador

## M14 — Perfis e transparência

**A. Partidas públicas**

- [ ] Quem está logado vê perfil, histórico, partidas encerradas e análises
- [ ] Análise de terceiro roda no navegador dele e não é salva

**B. Estatísticas com filtro**

- [ ] Todas, nativas (contra jogadores ou Stockfish), importadas, Chess.com,
      Lichess e outros PGN
- [ ] Desempenho por fase do jogo

**C. Identidade e aparência**

- [ ] Nome, bio e foto (reduzida no navegador e guardada no Postgres)
- [ ] Temas de tabuleiro e conjuntos de peças, salvos por jogador

## M15 — Entre jogadores

Só partidas nativas entre pessoas contam para placar e rating.

- [ ] Histórico entre dois jogadores: placar, por cor e por controle de tempo
- [ ] Comparação lado a lado (resultados, precisão, classificações, aberturas)
- [ ] Rating calculado no servidor a partir dos resultados, por ritmo, e ranking

## M16 — Ala de estudos

**A. Treino com os seus erros**

- [ ] Posições dos erros graves das partidas analisadas; achar o lance certo

**B. Lições fixas**

- [ ] Mates básicos, finais e táticas, partindo dos puzzles CC0 do Lichess
- [ ] Progresso por jogador

**C. Trilha adaptada**

- [ ] Salvar o tipo do erro e sugerir lições pelos mais frequentes

## M17 — No ar na nuvem

Regras em ADR-051. Fica por último: até aqui tudo é feito e testado localmente.

**A. Fechar o acesso**

- [ ] Cadastro só por convite
- [ ] Redefinição de senha pelo administrador, sem e-mail
- [ ] Limite de requisições no cadastro e no convite; login atrás do proxy
- [ ] Senha do banco obrigatória em produção (sem o default `chesslab`)

**B. Infraestrutura**

- [ ] Compose de produção com HTTPS no proxy (Caddy ou similar), sem buffering na
      rota de SSE, e só 80/443 abertas
- [ ] Imagens multi-arquitetura construídas fora da VM e publicadas em registry
- [ ] Deploy que aplica migrations e permite voltar à versão anterior
- [ ] Backup automático do Postgres para fora da VM, **com restauração testada**
- [ ] Escolher o provedor, conferindo os limites do plano gratuito na hora
- [ ] Documentar no README

# 3. Depois, se fizer falta

Lista de amigos e desafio direto, notificação de "sua vez" e de desafio, app
instalável no celular, assistir partida ao vivo, Chess960 e posição inicial livre,
alerta de precisão suspeita, matchmaking e torneios, recuperação de senha por
e-mail e OAuth, árvore de variantes, LLM só para redigir explicações.

# 4. Dívidas

| Item                                                                 | Quando resolver            |
| -------------------------------------------------------------------- | -------------------------- |
| Elo dos níveis `novice` e `easy` não é calibrado                     | quando houver partidas     |
| Bandeira caída do Stockfish não é reivindicada por ninguém           | se incomodar               |
| Partida cronometrada não joga offline (ADR-017)                      | se incomodar               |
| Estado em memória (login e SSE) impede uma segunda instância da API  | só se uma VM não bastar    |
| Análise antiga só ganha precisão e contagens quando a partida reabre | se atrapalhar a comparação |

# 5. Regras de trabalho

Estão no [`CLAUDE.md`](./CLAUDE.md). Ao concluir uma fatia: apagar os itens daqui,
registrar a decisão no `ARCHITECTURE.md` se houver e atualizar o `README.md`.
