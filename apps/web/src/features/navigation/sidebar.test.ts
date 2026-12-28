import { describe, expect, it } from 'vitest';

import { ACCOUNT_ROUTES, NAV_ITEMS } from './sidebar.js';

describe('NAV_ITEMS', () => {
  it('cada rota marca no maximo um lugar do menu', () => {
    const marked = [...NAV_ITEMS.flatMap((item) => item.active), ...ACCOUNT_ROUTES];
    expect(new Set(marked).size).toBe(marked.length);
  });
});
