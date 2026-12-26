/** Os desenhos de cada trilha. Fora de `lessons.ts`, que e puro. */
import knight from '../../assets/pieces/wN.png';
import rook from '../../assets/pieces/wR.png';
import crown from '../../assets/study/crown.png';
import endgames from '../../assets/study/endgames.png';
import mates from '../../assets/study/mates.png';
import tactics from '../../assets/study/tactics.png';
import type { Track } from './lessons.js';

export const TRACK_ART: Readonly<Record<Track, string>> = { mates, tactics, endgames };

/** Versao pequena, para o quadro ao lado de um titulo. */
export const TRACK_BADGES: Readonly<Record<Track, string>> = {
  mates: crown,
  tactics: knight,
  endgames: rook,
};
