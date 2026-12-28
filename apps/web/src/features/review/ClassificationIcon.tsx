/**
 * O selo de uma categoria de lance, em pixel art. O desenho ja traz o circulo e
 * a cor; o tamanho vem de quem o usa, pelo `.class-badge` em volta.
 */
import best from '../../assets/classification/best.png';
import blunder from '../../assets/classification/blunder.png';
import book from '../../assets/classification/book.png';
import brilliant from '../../assets/classification/brilliant.png';
import excellent from '../../assets/classification/excellent.png';
import forced from '../../assets/classification/forced.png';
import good from '../../assets/classification/good.png';
import great from '../../assets/classification/great.png';
import inaccuracy from '../../assets/classification/inaccuracy.png';
import miss from '../../assets/classification/miss.png';
import mistake from '../../assets/classification/mistake.png';
import tricky from '../../assets/classification/tricky.png';
import type { MoveLabel } from './moveLabel.js';

const ICONS: Readonly<Record<MoveLabel, string>> = {
  brilliant,
  great,
  best,
  excellent,
  good,
  tricky,
  book,
  forced,
  inaccuracy,
  mistake,
  miss,
  blunder,
  // Modo Mentor: os mesmos desenhos, sem arte nova.
  legendary: brilliant,
  outstanding: great,
  solid: good,
  slip: mistake,
  disaster: blunder,
};

interface ClassificationIconProps {
  classification: MoveLabel;
}

export function ClassificationIcon({ classification }: ClassificationIconProps) {
  return <img className="class-icon" src={ICONS[classification]} alt="" />;
}
