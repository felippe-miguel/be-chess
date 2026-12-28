/** Os icones da interface, todos no mesmo traco. */
import type { ButtonHTMLAttributes } from 'react';

const PATHS = {
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  book: 'M5 4h14v16H7a2 2 0 01-2-2zM5 18a2 2 0 012-2h12',
  flip: 'M7 20V4M3 8l4-4 4 4M17 4v16M13 16l4 4 4-4',
  soundOn: 'M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11',
  soundOff: 'M4 9v6h4l5 4V5L8 9H4zM16 9l6 6M22 9l-6 6',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  play: 'M7 4l13 8-13 8z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  users:
    'M9 4a4 4 0 100 8 4 4 0 000-8zM2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 8M18 15c2.500.6 4 2.700 4 6',
  user: 'M12 3a4 4 0 100 8 4 4 0 000-8zM4 21c0-4 3.500-6 8-6s8 2 8 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 12h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  crown: 'M3 7l4.500 4L12 4l4.500 7L21 7l-2 12H5z',
  chevron: 'M9 5l7 7-7 7',
  back: 'M19 12H5M11 6l-6 6 6 6',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  calendar: 'M4 6h16v14H4zM4 11h16M8 3v5M16 3v5',
  share:
    'M18 3a3 3 0 100 6 3 3 0 000-6zM6 9a3 3 0 100 6 3 3 0 000-6zM18 15a3 3 0 100 6 3 3 0 000-6zM8.600 10.500l6.800-3M8.600 13.500l6.800 3',
  first: 'M6 5v14M19 5l-9 7 9 7z',
  prev: 'M15 5l-8 7 8 7',
  next: 'M9 5l8 7-8 7',
  last: 'M18 5v14M5 5l9 7-9 7z',
  pause: 'M8 5v14M16 5v14',
  chart: 'M5 20V11M12 20V4M19 20v-6',
  plus: 'M12 5v14M5 12h14',
  undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  flame: 'M12 3c1 3 6 5 6 11a6 6 0 01-12 0c0-3 2-4 2-7 2 1 3 2 3 4 2-2 2-5 1-8z',
  timer: 'M12 7a7 7 0 100 14 7 7 0 000-14zM12 10v4l3 2M9 3h6M12 3v4',
  pencil: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  sliders: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  logout: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  palette:
    'M12 3a9 9 0 100 18c2 0 1-3 2-4s5 1 7-3c1-6-4-11-9-11zM7.500 11h.01M10 7h.01M15 7h.01',
  trend: 'M3 3v18h18M7 14l4-4 3 3 6-7',
  warning: 'M12 3L2 21h20zM12 10v5M12 18h.01',
  clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l4 2',
  layers: 'M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5',
  open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  filter: 'M3 4h18l-7 8v7l-4-2v-5z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  search: 'M10 3a7 7 0 100 14 7 7 0 000-14zM15 15l6 6',
  refresh: 'M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="line-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** O que o botao faz: vira a dica do mouse e o nome para leitor de tela. */
  label: string;
}

export function IconButton({ icon, label, className = '', ...rest }: IconButtonProps) {
  return (
    <button
      {...rest}
      type="button"
      className={`icon-button ${className}`.trim()}
      aria-label={label}
      title={label}
    >
      <Icon name={icon} />
    </button>
  );
}
