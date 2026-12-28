/** Menu principal: lateral fixa no desktop, gaveta sobre uma barra no celular. */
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
import { ACCOUNT_ROUTES, NAV_ITEMS, type NavIcon } from './sidebar.js';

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
  // So importa no celular: no desktop o CSS mantem a lateral sempre aberta.
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      const target = event.target as Node;
      // O botao fica fora do painel: sem este desvio, o pointerdown dele
      // fechava e o click, em seguida, reabria.
      if (panel.current?.contains(target) || toggle.current?.contains(target)) {
        return;
      }
      close();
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
    <div className={`nav${open ? ' nav-open' : ''}`}>
      <div className="nav-topbar">
        <button
          ref={toggle}
          type="button"
          className="nav-toggle"
          aria-expanded={open}
          aria-controls="nav-drawer"
          aria-label={open ? 'Recolher o menu' : 'Expandir o menu'}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? 'close' : 'menu'} />
        </button>
        <img className="nav-topbar-mark" src="/favicon.png" alt="BeChess" />
      </div>

      <div className="nav-backdrop" role="presentation" onClick={close} />

      <nav className="nav-panel" id="nav-drawer" aria-label="Principal" ref={panel}>
        <div className="nav-brand">
          <img className="nav-logo" src={logo} alt="BeChess" />
        </div>

        <ul className="nav-items">
          {NAV_ITEMS.map((item) => (
            <li key={item.label}>
              <a
                className="nav-link"
                href={routeToHash(item.route)}
                aria-current={item.active.includes(route.name) ? 'page' : undefined}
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
