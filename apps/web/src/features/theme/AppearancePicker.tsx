/** Escolha do tabuleiro e das pecas, com previa. */
import { PIECES } from './pieces.js';
import { useTheme } from './ThemeContext.js';
import { BOARD_THEMES, boardThemeOf, PIECE_SETS, pieceSetOf } from './themes.js';

const PREVIEW = ['wK', 'bQ', 'wN', 'bP'] as const;

export function AppearancePicker() {
  const { boardTheme, pieceSet, change } = useTheme();
  const { light, dark } = boardThemeOf(boardTheme);
  const pieces = PIECES[pieceSetOf(pieceSet)];

  return (
    <section className="profile-card">
      <h3>Aparência</h3>
      <div className="appearance-preview" aria-hidden="true">
        {PREVIEW.map((key, index) => {
          const Piece = pieces[key];
          return (
            <span key={key} style={{ background: index % 2 === 0 ? light : dark }}>
              {Piece === undefined ? null : <Piece />}
            </span>
          );
        })}
      </div>
      <div className="choice-row" role="group" aria-label="Tabuleiro">
        {BOARD_THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            aria-pressed={theme.id === boardTheme}
            onClick={() => {
              change({ boardTheme: theme.id });
            }}
          >
            <span
              className="board-swatch"
              style={{
                background: `linear-gradient(135deg, ${theme.light} 50%, ${theme.dark} 50%)`,
              }}
            />
            {theme.label}
          </button>
        ))}
      </div>
      <div className="choice-row" role="group" aria-label="Peças">
        {PIECE_SETS.map((set) => (
          <button
            key={set.id}
            type="button"
            aria-pressed={set.id === pieceSet}
            onClick={() => {
              change({ pieceSet: set.id });
            }}
          >
            {set.label}
          </button>
        ))}
      </div>
    </section>
  );
}
