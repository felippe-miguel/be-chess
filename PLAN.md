# BeChess — Plano

**Atualizado em:** 2026-12-26

O **porquê** das decisões está no [`ARCHITECTURE.md`](./ARCHITECTURE.md); como
rodar, no [`README.md`](./README.md). Item concluído sai daqui: o contrato passa a
ser o código.

# 1. O que existe

Home com atalhos; jogo local, contra o Stockfish e online por convite, com relógio, revanche e empate
por acordo; importação e exportação de PGN; review no navegador com classificação,
coach e uma análise por jogador; perfis públicos, filtros por origem, comparação,
rating e ranking; temas; ala de estudos; e os arquivos de deploy para a nuvem.

# 2. Redesign visual

Identidade pixel art e dark fantasy, sem tocar em backend, regras ou contratos, e
sem exibir dado que não existe. O tabuleiro nunca fica menor que o anterior ao
redesign. Cada etapa é um PR reversível; há revisão visual após as etapas 1, 4 e 5.

- [ ] 5. Conferir na tela a análise em quatro abas
- [ ] 6. Conferir na tela o jogo, o online e o novo jogo
- [ ] 7. Conferir na tela partidas, perfil e comparação (refeitos pelas
      referências) e jogadores
- [ ] 8. Conferir Estudos, lição, exercício e lista de erros. Faltam conta e convite
      (pedem referência). O tabuleiro do
      exercício ainda reserva largura de uma barra de vantagem que não tem
- [ ] 9. Conferir as peças pixel no tabuleiro (Perfil, "Aparência")
- [ ] 10. Refinamento, acessibilidade e fim do `legacy.css`. Decidir se o menu fica
      sempre aberto e então apagar o trilho
- [ ] Conferir o Início: proporções, conquistas e mapa de atividade (calculados no
      navegador, sem gravar nada)

# 3. Próximos passos

- [ ] Conferir na tela a home, as colunas fixas do jogo, a lista de erros e as
      etapas M12 a M16 (código pronto e testado)
- [ ] Atualizar o homelab, com backup antes: há três migrations novas
- [ ] Escolher o provedor da VM, conferindo os limites do plano gratuito na hora
- [ ] Primeiro deploy, seguindo `infrastructure/deploy/README.md`, e lá conferir:
      certificado, imagem ARM, workflow de release e cópia do backup com `rclone`

# 4. Depois, se fizer falta

Lista de amigos e desafio direto, notificação de "sua vez" e de desafio, app
instalável no celular, assistir partida ao vivo, Chess960 e posição inicial livre,
alerta de precisão suspeita, matchmaking e torneios, recuperação de senha por
e-mail e OAuth, árvore de variantes, LLM só para redigir explicações.

# 5. Dívidas

| Item                                                                        | Quando resolver            |
| --------------------------------------------------------------------------- | -------------------------- |
| Elo dos níveis `novice` e `easy` não é calibrado                            | quando houver partidas     |
| Bandeira caída do Stockfish não é reivindicada por ninguém                  | se incomodar               |
| Partida cronometrada não joga offline (ADR-017)                             | se incomodar               |
| Bundle do web passou de 500 KB; estudos e perfil podem carregar sob demanda | se a abertura ficar lenta  |
| Treino abre a partida no fim, não no lance do erro                          | se incomodar               |
| Estado em memória (login e SSE) impede uma segunda instância da API         | só se uma VM não bastar    |
| Análise antiga só ganha precisão e contagens quando a partida reabre        | se atrapalhar a comparação |

# 6. Regras de trabalho

Estão no [`CLAUDE.md`](./CLAUDE.md). Ao concluir uma fatia: apagar os itens daqui,
registrar a decisão no `ARCHITECTURE.md` se houver e atualizar o `README.md`.
