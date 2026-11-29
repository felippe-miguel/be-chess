# ChessLab — Instruções para o Claude Code

## Modo de trabalho: eu planejo, subagentes Sonnet implementam

**Esta é a forma padrão de trabalhar neste projeto.** Vale para toda milestone,
sem precisar ser pedido de novo.

### O que fica comigo (Opus, a sessão principal)

- Escopo da milestone e ordem das fatias de entrega
- Contratos: tipos, interfaces, assinaturas públicas, schema de banco, formato
  de requisição/resposta dos endpoints
- Fronteiras entre pacotes (ADR-007 e as regras do `PLAN.md` §5)
- Decisões arquiteturais e seu registro como ADR no `ARCHITECTURE.md`
- Revisão do que os subagentes produzem, antes de considerar a fatia pronta
- Atualização do `PLAN.md` e do `README.md` ao fechar a milestone

### O que vai para subagentes Sonnet

O trabalho braçal, depois que o contrato já está definido: implementação de
funções cuja assinatura eu já escrevi, testes, migrations, boilerplate de
configuração, wiring de componentes, Dockerfiles, scripts.

Como delegar:

- `Agent` com `model: "sonnet"`, um subagente por fatia independente
- Fatias independentes vão em **paralelo**, no mesmo bloco de chamadas
- O briefing do subagente precisa carregar o contrato **por completo** — tipos,
  assinaturas, nomes de arquivo, convenções do pacote vizinho. Subagente começa
  sem contexto; contrato implícito volta como invenção.
- O briefing diz explicitamente o que **não** mudar (fronteiras de pacote,
  arquivos de outra fatia)
- Cada fatia termina com `pnpm typecheck`, `pnpm test` e `pnpm lint` verdes

Decisão de arquitetura que aparecer no meio da implementação **volta para mim** —
subagente não decide contrato nem cria ADR.

## Convenções do código

- Comentários e documentação em português; identificadores em inglês
- Pacotes internos são consumidos como fonte TS, sem build step (ADR-001)
- `chess-core` não conhece banco, HTTP nem engine; SQL vive só na camada de
  persistência; lógica delicada de UI sai do React e vira módulo puro testável
  em Node (ADR-008)
- Pacote novo só quando existir código que o justifique (ADR-007)

## Documentos

| Arquivo           | Papel                                          |
| ----------------- | ---------------------------------------------- |
| `review.md`       | Visão do produto e escopo funcional            |
| `ARCHITECTURE.md` | **Porquê** das decisões técnicas (ADRs)        |
| `PLAN.md`         | **Estado** e passo a passo de cada feature     |
| `README.md`       | Como executar e como jogar                     |
| `CLAUDE.md`       | Este arquivo: como trabalhar neste repositório |
