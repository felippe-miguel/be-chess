/** Menu principal: lateral nas telas de painel, trilho no jogo, barra no celular. */
import { useEffect, useRef, useState } from 'react';

import logo from '../../assets/logo.png';
import bookIcon from '../../assets/nav/book.png';
import homeIcon from '../../assets/nav/home.png';
import listIcon from '../../assets/nav/list.png';
import playIcon from '../../assets/nav/play.png';
import usersIcon from '../../assets/nav/users.png';
import type { AccountDto } from '../../services/api.js';
import { Avatar } from '../ui/Avatar.js';
import { Icon } from '../ui/Icon.js';
import { routeToHash, type Route } from './route.js';
import {
  ACCOUNT_ROUTES,
  KEEP_OPEN,
  NAV_ITEMS,
  sidebarMode,
  type NavIcon,
} from './sidebar.js';

const ICONS: Readonly<Record<NavIcon, string>> = {
  home: homeIcon,
  play: playIcon,
  list: listIcon,
  book: bookIcon,
  users: usersIcon,
};

interface NavMenuProps {
  route: Route;
  account: AccountDto | null;
}

export function NavMenu({ route, account }: NavMenuProps) {
  const mode = KEEP_OPEN ? 'full' : sidebarMode(route);
  const [expanded, setExpanded] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const open = mode === 'rail' && expanded;
  // Recolhido so o icone aparece: a dica diz o nome.
  const tooltip = (label: string) => (mode === 'rail' && !open ? label : undefined);
  const close = () => setExpanded(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (!panel.current?.contains(event.target as Node)) {
        close();
      }
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        close();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={`nav nav-${mode}${open ? ' nav-open' : ''}`}>
      <nav className="nav-panel" aria-label="Principal" ref={panel}>
        <div className="nav-brand">
          <img className="nav-mark" src="/favicon.png" alt="BeChess" />
          <img className="nav-logo" src={logo} alt="BeChess" />
        </div>

        {mode === 'rail' ? (
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-label={open ? 'Recolher o menu' : 'Expandir o menu'}
            title={open ? 'Recolher o menu' : 'Expandir o menu'}
            onClick={() => setExpanded((value) => !value)}
          >
            <Icon name={open ? 'close' : 'menu'} />
          </button>
        ) : null}

        <ul className="nav-items">
          {NAV_ITEMS.map((item) => (
            <li key={item.label}>
              <a
                className="nav-link"
                href={routeToHash(item.route)}
                aria-current={item.active.includes(route.name) ? 'page' : undefined}
                title={tooltip(item.label)}
                onClick={close}
              >
                <img className="nav-icon" src={ICONS[item.icon]} alt="" />
                <span className="nav-label">{item.label}</span>
              </a>
            </li>
          ))}
        </ul>

        <div className="nav-art" aria-hidden="true" />

        <a
          className="nav-link nav-account"
          href={routeToHash({ name: 'profile' })}
          aria-current={ACCOUNT_ROUTES.includes(route.name) ? 'page' : undefined}
          title={tooltip(account?.name ?? 'Entrar')}
          onClick={close}
        >
          {account === null ? (
            <Icon name="user" />
          ) : (
            <Avatar name={account.name} avatarUrl={account.avatarUrl} />
          )}
          <span className="nav-label">{account?.name ?? 'Entrar'}</span>
        </a>
      </nav>
    </div>
  );
}
