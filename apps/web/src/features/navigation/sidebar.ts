/** O que o menu mostra em cada rota (ADR-056). */
import type { Route } from './route.js';

type RouteName = Route['name'];

export type NavIcon = 'home' | 'play' | 'list' | 'book' | 'users';

export interface NavItem {
  route: Route;
  label: string;
  icon: NavIcon;
  /** Rotas que deixam este item marcado. */
  active: readonly RouteName[];
}

export const NAV_ITEMS: readonly NavItem[] = [
  { route: { name: 'home' }, label: 'Início', icon: 'home', active: ['home'] },
  {
    route: { name: 'game', id: null },
    label: 'Jogar',
    icon: 'play',
    active: ['game', 'newGame', 'online', 'invite'],
  },
  {
    route: { name: 'history' },
    label: 'Partidas',
    icon: 'list',
    active: ['history', 'watch'],
  },
  {
    route: { name: 'study', item: null },
    label: 'Estudos',
    icon: 'book',
    active: ['study'],
  },
  {
    route: { name: 'players' },
    label: 'Jogadores',
    icon: 'users',
    active: ['players', 'player', 'compare'],
  },
];

/** O proprio perfil nao e item do menu: e o bloco da conta, no rodape. */
export const ACCOUNT_ROUTES: readonly RouteName[] = ['profile', 'signup'];
