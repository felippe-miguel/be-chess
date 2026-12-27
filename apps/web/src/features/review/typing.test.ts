import { describe, expect, it } from 'vitest';

import { CHAR_MS, DROP_MS, typingSchedule } from './typing.js';

describe('typingSchedule', () => {
  it('digita um trecho após o outro, e o próximo veredito espera o anterior', () => {
    const played = typingSchedule(0, ['ab', '♞c']);
    expect(played.starts).toEqual([DROP_MS, DROP_MS + 2 * CHAR_MS]);
    expect(played.end).toBe(DROP_MS + 4 * CHAR_MS);
    expect(typingSchedule(played.end, ['d']).starts).toEqual([played.end + DROP_MS]);
  });
});
