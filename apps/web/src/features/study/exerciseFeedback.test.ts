import { describe, expect, it } from 'vitest';

import { exerciseFeedback } from './exerciseFeedback.js';

describe('exerciseFeedback', () => {
  it('lembra o erro enquanto se tenta de novo', () => {
    expect(exerciseFeedback('solving', false, false).tone).toBe('neutral');
    expect(exerciseFeedback('solving', true, false).tone).toBe('bad');
  });

  it('so chama de acerto quem resolveu de primeira e sem dica', () => {
    expect(exerciseFeedback('solved', false, false).title).toBe('Acerto!');
    expect(exerciseFeedback('solved', true, false).title).toBe('Certo!');
    expect(exerciseFeedback('solved', false, true).title).toBe('Certo!');
  });
});
