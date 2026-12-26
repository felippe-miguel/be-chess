/** O desenho do ritmo, pelo comeco do texto ("Blitz 3+2"). */
import bolt from '../../assets/stats/bolt.png';
import flame from '../../assets/stats/flame.png';
import timer from '../../assets/stats/timer.png';

const ICONS: Readonly<Record<string, string>> = {
  Bullet: bolt,
  Blitz: flame,
  Rapid: timer,
};

export function speedIcon(speed: string | null): string | undefined {
  return ICONS[speed?.split(' ')[0] ?? ''];
}
