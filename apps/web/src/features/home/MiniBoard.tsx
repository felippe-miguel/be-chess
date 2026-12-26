/** A posicao de uma partida, so para reconhecer: nao se joga nele. */
import { Chessboard } from 'react-chessboard';

import type { PlayerColor } from '../../services/api.js';
import { PIECES } from '../theme/pieces.js';
import { useTheme } from '../theme/ThemeContext.js';
import { boardThemeOf, pieceSetOf } from '../theme/themes.js';

export function MiniBoard({ fen, color }: { fen: string; color: PlayerColor }) {
  const theme = useTheme();
  const colors = boardThemeOf(theme.boardTheme);

  return (
    <div className="home-mini-board" inert>
      <Chessboard
        options={{
          id: 'home-mini',
          position: fen,
          boardOrientation: color === 'w' ? 'white' : 'black',
          pieces: PIECES[pieceSetOf(theme.pieceSet)],
          lightSquareStyle: { backgroundColor: colors.light },
          darkSquareStyle: { backgroundColor: colors.dark },
          showNotation: false,
          showAnimations: false,
          allowDragging: false,
          allowDrawingArrows: false,
        }}
      />
    </div>
  );
}
