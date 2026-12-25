/**
 * Abas da barra lateral: identidade e rotulos em um modulo puro, fora do
 * React (ADR-008), para que a lista e o type guard sejam testaveis em Node.
 *
 * Lances e navegacao aparecem em "Partida" e em "Review". "Review" so existe
 * quando a partida o libera (ADR-047).
 */

export const SIDE_TAB_IDS = ['game', 'review', 'new-game'] as const;

export type SideTabId = (typeof SIDE_TAB_IDS)[number];

/** Aba aberta quando a tela monta. */
export const DEFAULT_SIDE_TAB: SideTabId = 'game';

export const SIDE_TAB_LABELS: Record<SideTabId, string> = {
  game: 'Partida',
  review: 'Review',
  'new-game': 'Novo jogo',
};

export function visibleSideTabs(
  reviewUnlocked: boolean,
  watching = false,
): readonly SideTabId[] {
  return SIDE_TAB_IDS.filter(
    (id) => (reviewUnlocked || id !== 'review') && !(watching && id === 'new-game'),
  );
}

export function isSideTabId(value: string): value is SideTabId {
  return (SIDE_TAB_IDS as readonly string[]).includes(value);
}
