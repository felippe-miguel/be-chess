/**
 * Seletor de abas da barra lateral. Puramente apresentacional: a aba ativa
 * e estado do `GameView`, que decide quais blocos renderizar.
 */
import { Icon, type IconName } from '../ui/Icon.js';
import { SIDE_TAB_LABELS } from './sideTabsModel.js';
import type { SideTabId } from './sideTabsModel.js';

const TAB_ICONS: Record<SideTabId, IconName> = {
  game: 'list',
  review: 'chart',
  'new-game': 'plus',
};

interface SideTabsProps {
  tabs: readonly SideTabId[];
  active: SideTabId;
  onSelect(tab: SideTabId): void;
}

export function SideTabs({ tabs, active, onSelect }: SideTabsProps) {
  return (
    <div className="side-tabs" role="tablist" aria-label="Blocos da barra lateral">
      {tabs.map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === active}
          className={id === active ? 'side-tab side-tab-active' : 'side-tab'}
          onClick={() => {
            onSelect(id);
          }}
        >
          <Icon name={TAB_ICONS[id]} />
          {SIDE_TAB_LABELS[id]}
        </button>
      ))}
    </div>
  );
}
