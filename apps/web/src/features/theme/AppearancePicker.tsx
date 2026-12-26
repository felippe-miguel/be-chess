/** Escolha do tabuleiro e das pecas, cada opcao mostrando como fica. */
import { Panel } from '../ui/Panel.js';
import { PIECES } from './pieces.js';
import { useTheme } from './ThemeContext.js';
import { BOARD_THEMES, PIECE_SETS } from './themes.js';

const PREVIEW = ['wN', 'bN'] as const;

export function AppearancePicker() {
  const { boardTheme, pieceSet, change } = useTheme();

  return (
    <Panel
      title="Aparência"
      icon="palette"
      subtitle="Personalize o visual do seu tabuleiro e das peças."
      className="appearance"
    >
      <div className="appearance-groups">
        <div>
          <h4>Tema do tabuleiro</h4>
          <div className="appearance-options" role="group" aria-label="Tabuleiro">
            {BOARD_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                className="appearance-option"
                aria-pressed={theme.id === boardTheme}
                aria-label={theme.label}
                title={theme.label}
                onClick={() => change({ boardTheme: theme.id })}
              >
                <span
                  className="board-swatch"
                  style={{
                    background: `conic-gradient(${theme.dark} 25%, ${theme.light} 0 50%, ${theme.dark} 0 75%, ${theme.light} 0) 0 0 / 50% 50%`,
                  }}
                />
              </button>
            ))}
          </div>
        </div>
        <div>
          <h4>Tema das peças</h4>
          <div className="appearance-options" role="group" aria-label="Peças">
            {PIECE_SETS.map((set) => (
              <button
                key={set.id}
                type="button"
                className="appearance-option piece-option"
                aria-pressed={set.id === pieceSet}
                aria-label={set.label}
                title={set.label}
                onClick={() => change({ pieceSet: set.id })}
              >
                {PREVIEW.map((key) => {
                  const Piece = PIECES[set.id][key];
                  return <span key={key}>{Piece === undefined ? null : <Piece />}</span>;
                })}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
