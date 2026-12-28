/** O cartao "Seus padroes": o que melhorar e o que vai bem, com os numeros. */
import { routeToHash } from '../navigation/route.js';
import { Icon, type IconName } from '../ui/Icon.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import type { BackfillProgress } from './backfill.js';
import { MIN_GAMES, type GamePattern, type PlayerPatterns } from './patterns.js';

const LINKED_GAMES = 3;

interface PatternsCardProps {
  patterns: PlayerPatterns;
  reading: BackfillProgress | null;
  onOpen(item: string): void;
}

export function PatternsCard({ patterns, reading, onOpen }: PatternsCardProps) {
  const { games, missing, weaknesses, strengths, advice } = patterns;

  function column(
    title: string,
    icon: IconName,
    tone: string,
    points: readonly GamePattern[],
  ) {
    return (
      <div className={`study-pattern-column ${tone}`}>
        <h4>
          <Icon name={icon} />
          {title}
        </h4>
        {points.length === 0 ? (
          <p className="panel-section-note">Nada se repetiu o bastante.</p>
        ) : (
          <ul>
            {points.map((point) => {
              const count = `em ${String(point.games.length)} das últimas ${String(games)} partidas`;
              const { lessonId } = point;
              return (
                <li key={point.id}>
                  <strong>{point.text}</strong>
                  <small>
                    {count} ({point.total} {point.total === 1 ? 'vez' : 'vezes'})
                  </small>
                  <ProgressBar
                    value={point.games.length}
                    max={games}
                    label={`${point.text}: ${count}`}
                  />
                  <div className="study-pattern-links">
                    {point.games.slice(0, LINKED_GAMES).map((game) => (
                      <a key={game.id} href={routeToHash({ name: 'game', id: game.id })}>
                        {game.label}
                      </a>
                    ))}
                    {lessonId === null ? null : (
                      <button type="button" onClick={() => onOpen(lessonId)}>
                        Ver lição
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <section className="profile-card study-patterns">
      <h3>Seus padrões</h3>
      {reading === null ? null : (
        <p className="panel-section-note" role="status">
          Lendo partidas antigas: {reading.done} de {reading.total}
        </p>
      )}
      {missing > 0 ? (
        // Enquanto le, a conta de quantas faltam ainda muda.
        reading === null ? (
          <p className="panel-section-note">
            Analise mais {missing} {missing === 1 ? 'partida' : 'partidas'} para ver o que
            se repete: são precisas pelo menos {MIN_GAMES}.
          </p>
        ) : null
      ) : (
        <>
          <div className="study-pattern-columns">
            {column('O que melhorar', 'target', 'study-pattern-bad', weaknesses)}
            {column('O que você faz bem', 'crown', 'study-pattern-good', strengths)}
          </div>
          {advice === null ? null : (
            <p>
              <strong>Na próxima partida:</strong> {advice}
            </p>
          )}
        </>
      )}
    </section>
  );
}
