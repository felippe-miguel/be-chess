/** A reacao do mago a cada categoria de lance. */
import best from '../../assets/wizard/best.png';
import blunder from '../../assets/wizard/blunder.png';
import book from '../../assets/wizard/book.png';
import brilliant from '../../assets/wizard/brilliant.png';
import excellent from '../../assets/wizard/excellent.png';
import forced from '../../assets/wizard/forced.png';
import good from '../../assets/wizard/good.png';
import great from '../../assets/wizard/great.png';
import inaccuracy from '../../assets/wizard/inaccuracy.png';
import miss from '../../assets/wizard/miss.png';
import mistake from '../../assets/wizard/mistake.png';
import tricky from '../../assets/wizard/tricky.png';
import type { MoveLabel } from './moveLabel.js';

export const WIZARD_ART: Readonly<Record<MoveLabel, string>> = {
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
  // Modo Mentor. O deslize usa a reacao mais branda, a da imprecisao.
  legendary: brilliant,
  outstanding: great,
  solid: good,
  slip: inaccuracy,
  disaster: blunder,
};
