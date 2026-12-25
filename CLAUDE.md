# ChessLab — Instruções para o Claude Code

## Modo de trabalho: eu implemento, sem subagentes

**Esta é a forma padrão de trabalhar neste projeto.** Vale para toda
milestone, sem precisar ser pedido de novo.

### Sem delegação

Nada de `Agent`, nada de `delegate_task`: a implementação é minha, do contrato
ao arquivo final. Subagente começa sem contexto, e reescrever o contrato no
briefing multiplica o custo em vez de dividir.

Se uma fatia parece grande demais para fazer sozinho, o sinal **não** é
"delegue". É cortar escopo.

### Sempre propor a versão mais simples

A opção mais simples e leve é a recomendação padrão, não a alternativa de
rodapé. Antes de implementar, digo em uma linha o que a versão completa custa e
qual seria a versão enxuta — e começo pela enxuta, a menos que o Felippe peça o
contrário.

Desconfiar de feature que precisa de migration **mais** endpoint novo **mais**
módulo novo para um ganho que o front resolveria. O ADR-007 já diz isso de
pacotes ("pacote novo só quando existir código que o justifique"); a mesma
régua vale para features.

### Testes: código sim, tela não

Eu cubro **código** — funções puras, domínio, repositório, endpoints via
`inject()`. Teste de interação com a tela (Playwright, e2e, renderização) é
verificação manual do Felippe, feita jogando de verdade no navegador: não
escrevo nem configuro essa camada. Ao fechar uma milestone, listo o que ele
precisa conferir à mão.

### O que continua valendo

Escopo da milestone, contratos (tipos, interfaces, schema, formato dos
endpoints), fronteiras entre pacotes (ADR-007) e o registro das
decisões como ADR no `ARCHITECTURE.md` — isso tudo segue sendo trabalho de
pensar antes de escrever, não de pular. Cada fatia termina com `pnpm
typecheck`, `pnpm test`, `pnpm lint` e `pnpm format:check` verdes.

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
| `PLAN.md`         | **Estado** e roadmap                           |
| `ARCHITECTURE.md` | **Porquê** das decisões técnicas (ADRs)        |
| `README.md`       | Como executar e como jogar                     |
| `CLAUDE.md`       | Este arquivo: como trabalhar neste repositório |

Leia por seção, não por arquivo: estado e escopo no `PLAN.md`, porquê no ADR
específico (`grep` pelo número), contrato no código.

Mantenha-os curtos: item concluído sai do `PLAN.md`, e decisão revertida é
reescrita ou removida do `ARCHITECTURE.md`, sem renumerar as demais.
