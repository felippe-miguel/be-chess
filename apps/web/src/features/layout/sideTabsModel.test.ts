import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SIDE_TAB,
  isSideTabId,
  visibleSideTabs,
  SIDE_TAB_IDS,
  SIDE_TAB_LABELS,
} from './sideTabsModel.js';

describe('sideTabs', () => {
  it('reconhece os ids declarados', () => {
    for (const id of SIDE_TAB_IDS) {
      expect(isSideTabId(id)).toBe(true);
    }
  });

  it('rejeita valor fora da lista', () => {
    expect(isSideTabId('pgn')).toBe(false);
    expect(isSideTabId('')).toBe(false);
  });

  it('tem rotulo para toda aba', () => {
    for (const id of SIDE_TAB_IDS) {
      expect(SIDE_TAB_LABELS[id]).toBeTruthy();
    }
  });

  it('a aba default existe', () => {
    expect(isSideTabId(DEFAULT_SIDE_TAB)).toBe(true);
  });
});

describe('visibleSideTabs', () => {
  it('hides review until the game unlocks it', () => {
    expect(visibleSideTabs(false)).toEqual(['game', 'new-game']);
    expect(visibleSideTabs(true)).toEqual(['game', 'review', 'new-game']);
  });
});
