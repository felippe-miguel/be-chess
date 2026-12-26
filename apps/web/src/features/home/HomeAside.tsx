/** A coluna da direita: evolucao recente, conquistas e trilhas. */
import medalBook from '../../assets/home/medal-book.png';
import medalCrown from '../../assets/home/medal-crown.png';
import medalFire from '../../assets/home/medal-fire.png';
import medalKnight from '../../assets/home/medal-knight.png';
import medalLocked from '../../assets/home/medal-locked.png';
import medalTarget from '../../assets/home/medal-target.png';
import medalTrophy from '../../assets/home/medal-trophy.png';
import puzzleIcon from '../../assets/home/puzzle.png';
import endgamesScene from '../../assets/home/track-endgames.jpg';
import matesScene from '../../assets/home/track-mates.jpg';
import tacticsScene from '../../assets/home/track-tactics.jpg';
import bookIcon from '../../assets/nav/book.png';
import pawnIcon from '../../assets/pieces/wP.png';
import { routeToHash } from '../navigation/route.js';
import { LESSONS, TRACK_LABELS, type Track } from '../study/lessons.js';
import type { StudyProgress } from '../study/progress.js';
import type { PuzzleSet } from '../study/puzzles.js';
import { Panel } from '../ui/Panel.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import { isEarned, type Achievement, type AchievementId } from './achievements.js';
import { activityGrid, dayNumber, WEEKS } from './activity.js';
import { trackProgress } from './home.js';

const MEDALS: Readonly<Record<AchievementId, string>> = {
  trophy: medalTrophy,
  knight: medalKnight,
  target: medalTarget,
  book: medalBook,
  fire: medalFire,
  crown: medalCrown,
};

const SCENES: Readonly<Record<Track, string>> = {
  mates: matesScene,
  tactics: tacticsScene,
  endgames: endgamesScene,
};

const WEEKDAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'];

interface HomeAsideProps {
  /** Quando cada partida terminou e cada exercicio foi tentado. */
  times: readonly number[];
  /** Pontos de rating ganhos no periodo; `null` sem partida online nele. */
  points: number | null;
  awards: readonly Achievement[];
  study: { puzzles: PuzzleSet; progress: StudyProgress } | null;
}

export function HomeAside({ times, points, awards, study }: HomeAsideProps) {
  const now = Date.now();
  const grid = activityGrid(times, now);
  const since = grid[0]?.day ?? dayNumber(now);
  const recent =
    study === null
      ? []
      : [...study.progress.values()].filter(
          (item) =>
            item.solvedAt !== null && dayNumber(Date.parse(item.solvedAt)) >= since,
        );
  const solvedIds = new Set(recent.map((item) => item.itemId));
  const themes =
    study === null
      ? 0
      : LESSONS.filter((lesson) =>
          (study.puzzles.get(lesson.id) ?? []).some((exercise) =>
            solvedIds.has(exercise.itemId),
          ),
        ).length;
  const earned = awards.filter(isEarned).length;

  return (
    <aside className="home-aside">
      <Panel
        title={`Sua evolução (${String(WEEKS)} semanas)`}
        icon="chart"
        className="home-evolution"
      >
        <div className="home-activity">
          <div className="home-calendar" aria-label="Atividade por dia">
            {WEEKDAYS.map((day, index) => (
              <span key={index} aria-hidden="true">
                {day}
              </span>
            ))}
            {grid.map(({ day, level, count }) => (
              <span
                key={day}
                className={`home-day home-day-${level < 0 ? 'future' : String(level)}`}
                title={
                  level < 0
                    ? undefined
                    : `${new Date(day * 86_400_000).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}: ${String(count)}`
                }
              />
            ))}
          </div>
          <ul>
            <li>
              <img src={pawnIcon} alt="" />
              {points === null
                ? 'Sem rating'
                : `${points > 0 ? '+' : ''}${String(points)} pts`}
            </li>
            <li>
              <img src={puzzleIcon} alt="" />
              {recent.length} {recent.length === 1 ? 'exercício' : 'exercícios'}
            </li>
            <li>
              <img src={bookIcon} alt="" />
              {themes} {themes === 1 ? 'tema' : 'temas'}
            </li>
          </ul>
        </div>
      </Panel>

      <Panel title="Conquistas" icon="crown" art={medalTrophy} className="home-awards">
        <ul className="home-medals">
          {awards.map((award) => (
            <li key={award.id}>
              <img
                src={isEarned(award) ? MEDALS[award.id] : medalLocked}
                alt={`${award.name}${isEarned(award) ? '' : ' (bloqueada)'}`}
                title={`${award.name}: ${award.goal}`}
              />
            </li>
          ))}
        </ul>
        <details>
          <summary>
            {earned} de {awards.length} · ver todas
          </summary>
          <ul className="home-goals">
            {awards.map((award) => (
              <li key={award.id}>
                <img src={isEarned(award) ? MEDALS[award.id] : medalLocked} alt="" />
                <span>
                  <strong>{award.name}</strong>
                  <small>{award.goal}</small>
                </span>
                <span>
                  {award.progress}/{award.target}
                </span>
              </li>
            ))}
          </ul>
        </details>
      </Panel>

      <Panel
        title="Trilhas de estudo"
        icon="book"
        art={bookIcon}
        className="home-tracks"
        action={{
          label: 'Ver trilhas',
          href: routeToHash({ name: 'study', item: null }),
        }}
      >
        {study === null ? (
          <p className="panel-section-note">Não foi possível carregar o seu progresso.</p>
        ) : (
          trackProgress(LESSONS, study.puzzles, study.progress).map(
            ({ track, solved, total }) => (
              <a
                key={track}
                className="home-track"
                href={routeToHash({ name: 'study', item: null })}
                title={`${String(solved)} de ${String(total)} exercícios`}
              >
                <img src={SCENES[track]} alt="" />
                <span>{TRACK_LABELS[track]}</span>
                <span className="home-percent">
                  {total === 0 ? 0 : Math.round((100 * solved) / total)}%
                </span>
                <ProgressBar value={solved} max={total} label={TRACK_LABELS[track]} />
              </a>
            ),
          )
        )}
      </Panel>
    </aside>
  );
}
