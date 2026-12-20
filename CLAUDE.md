# ChessLab — Instruções para o Claude Code

## Modo de trabalho: eu implemento, sem subagentes

**Esta é a forma padrão de trabalhar neste projeto.** Vale para toda
milestone, sem precisar ser pedido de novo.

### Sem delegação

Nada de `Agent`, nada de `delegate_task`: a implementação é minha, do contrato
ao arquivo final. Até a M4 este projeto usava "Opus planeja, Sonnet
implementa"; a M4 (relógio) custou ~496k tokens em quatro subagentes para uma
feature que cabia num punhado de arquivos, e a regra foi revertida. O motivo é
estrutural, não de execução: subagente começa sem contexto, então o briefing
tem de reescrever todo o contrato que eu já tenho na cabeça — isso multiplica o
custo em vez de dividir.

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
endpoints), fronteiras entre pacotes (ADR-007 e `PLAN.md` §5) e o registro das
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
| `review.md`       | Visão do produto e escopo funcional            |
| `ARCHITECTURE.md` | **Porquê** das decisões técnicas (ADRs)        |
| `PLAN.md`         | **Estado** e passo a passo de cada feature     |
| `README.md`       | Como executar e como jogar                     |
| `CLAUDE.md`       | Este arquivo: como trabalhar neste repositório |

### Como ler esses documentos

Os cinco somam ~24k tokens, metade só no `ARCHITECTURE.md`. Ler tudo "para
pegar contexto" é o maior desperdício de orçamento deste projeto. A regra é ler
**por seção**, não por arquivo:

- **Pergunta de estado** ("o que falta na M7?") → só `PLAN.md` §1 e a seção §4.x
  da milestone em questão. §2 é histórico; não leia. Milestone concluída não tem
  mais passo a passo no plano — o contrato dela é o código.
- **Pergunta de contrato** ("como `chess-core` fala com `game-domain`?") → o
  código. Os pacotes são pequenos; a assinatura real vale mais que a prosa.
- **Pergunta de porquê** ("por que não há build step?") → `grep` o ADR por
  número ou título em `ARCHITECTURE.md` e leia só aquele ADR.
- **Pergunta de escopo de feature futura** → só a seção correspondente de
  `review.md` §2. §3 e §7 são ponteiros curtos para o `README.md` e o `PLAN.md`.
- **Pergunta de execução** ("como subo o banco?") → `README.md`.

Use `grep -n "^#" <arquivo>` para achar a seção e `sed -n 'A,Bp'` para ler só
ela. Reler um documento inteiro já lido na mesma conversa não acrescenta nada.
