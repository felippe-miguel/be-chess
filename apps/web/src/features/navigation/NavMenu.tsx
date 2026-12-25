/** Menu principal, presente em todas as telas. */
import { routeToHash, type Route } from './route.js';

interface NavMenuProps {
  current: Route['name'];
}

export function NavMenu({ current }: NavMenuProps) {
  const items: readonly {
    route: Route;
    label: string;
    active: readonly Route['name'][];
  }[] = [
    { route: { name: 'home' }, label: 'Início', active: ['home', 'profile', 'signup'] },
    {
      route: { name: 'game', id: null },
      label: 'Jogar',
      active: ['game', 'newGame', 'online', 'invite'],
    },
    { route: { name: 'history' }, label: 'Partidas', active: ['history', 'watch'] },
    { route: { name: 'study', item: null }, label: 'Estudos', active: ['study'] },
    {
      route: { name: 'players' },
      label: 'Jogadores',
      active: ['players', 'player', 'compare'],
    },
  ];

  return (
    <nav className="nav-menu" aria-label="Principal">
      {items.map((item) => (
        <a
          key={item.label}
          href={routeToHash(item.route)}
          aria-current={item.active.includes(current) ? 'page' : undefined}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}
