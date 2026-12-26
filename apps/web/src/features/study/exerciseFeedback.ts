/** O que o quadro de resposta diz em cada momento do exercicio. Puro (ADR-008). */
export type Phase = 'solving' | 'wrong' | 'reply' | 'revealing' | 'solved' | 'revealed';

export interface Feedback {
  readonly tone: 'neutral' | 'good' | 'bad';
  readonly title: string;
  readonly text: string;
}

export function exerciseFeedback(
  phase: Phase,
  /** Ja errou uma tentativa. */
  failed: boolean,
  hinted: boolean,
): Feedback {
  switch (phase) {
    case 'solving':
      return failed
        ? { tone: 'bad', title: 'Não foi esse', text: 'Tente de novo.' }
        : { tone: 'neutral', title: 'Sua vez', text: 'Encontre o melhor lance.' };
    case 'wrong':
      return { tone: 'bad', title: 'Não foi esse', text: 'Tente de novo.' };
    case 'reply':
      return { tone: 'good', title: 'Certo!', text: 'Continue.' };
    case 'revealing':
      return { tone: 'neutral', title: 'Solução', text: 'Veja no tabuleiro.' };
    case 'solved':
      return failed || hinted
        ? {
            tone: 'good',
            title: 'Certo!',
            text: 'Só conta como resolvido se acertar de primeira, sem dica.',
          }
        : { tone: 'good', title: 'Acerto!', text: 'Muito bem! Exercício resolvido.' };
    case 'revealed':
      return { tone: 'neutral', title: 'Solução', text: 'Essa era a solução.' };
  }
}
