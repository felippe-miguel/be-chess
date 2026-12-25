/** Menu principal, presente em todas as telas. */
import { routeToHash, type Route } from './route.js';

interface NavMenuProps {
  current: Route['name'];
  signedIn: boolean;
}

export function NavMenu({ current, signedIn }: NavMenuProps) {
  const items: readonly {
    route: Route;
    label: string;
    active: readonly Route['name'][];
  }[] = [
    { route: { name: 'game' }, label: 'Jogar', active: ['game', 'online', 'invite'] },
    { route: { name: 'history' }, label: 'Partidas', active: ['history', 'watch'] },
    { route: { name: 'study' }, label: 'Estudos', active: ['study'] },
    {
      route: { name: 'players' },
      label: 'Jogadores',
      active: ['players', 'player', 'compare'],
    },
    {
      route: { name: 'profile' },
      label: signedIn ? 'Perfil' : 'Entrar',
      active: ['profile'],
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
