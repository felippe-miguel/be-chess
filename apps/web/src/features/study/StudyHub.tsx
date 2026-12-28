/** O indice da ala de estudos: os proprios erros, o recomendado e as trilhas. */
import athena from '../../assets/study/athena-books.png';
import bulb from '../../assets/study/bulb.png';
import done from '../../assets/study/done.png';
import mistakesArt from '../../assets/study/mistakes.png';
import todo from '../../assets/study/todo.png';
import { Icon } from '../ui/Icon.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import type { BackfillProgress } from './backfill.js';
import { LESSONS, TRACK_LABELS, type Lesson, type Track } from './lessons.js';
import { PatternsCard } from './PatternsCard.js';
import type { PlayerPatterns } from './patterns.js';
import type { Recommendation } from './recommend.js';
import { TRACK_ART, TRACK_BADGES } from './trackArt.js';

const DESCRIPTIONS: Readonly<Record<Track, string>> = {
  mates: 'Aprenda os padrões essenciais de mate.',
  tactics: 'Reconheça ideias táticas e ganhe material.',
  endgames: 'Técnica e planos para converter vantagens.',
};

interface StudyHubProps {
  suggestions: readonly Recommendation[];
  /** Por que nenhuma sugestao tem motivo; `null` quando alguma tem. */
  note: string | null;
  patterns: PlayerPatterns;
  /** Partidas antigas sendo lidas; `null` quando nao ha. */
  reading: BackfillProgress | null;
  /** Percentual resolvido do conjunto de licoes. */
  percentOf(lessons: readonly Lesson[]): number;
  onOpen(item: string): void;
  onOpenMistakes(): void;
  /** Exercicios resolvidos ha 7 dias ou mais, prontos para revisar. */
  dueReviewCount: number;
  onOpenReview(): void;
}

export function StudyHub({
  suggestions,
  note,
  patterns,
  reading,
  percentOf,
  onOpen,
  onOpenMistakes,
  dueReviewCount,
  onOpenReview,
}: StudyHubProps) {
  return (
    <>
      <header className="study-hero">
        <Icon name="book" />
        <div>
          <h2>Estudos</h2>
          <p>Evolua seu xadrez com lições e trilhas guiadas.</p>
        </div>
        <img src={athena} alt="" />
      </header>

      <div className="study-grid">
        {dueReviewCount > 0 ? (
          <section className="profile-card study-mistakes study-review">
            <img src={bulb} alt="" />
            <div>
              <h3>Revisar hoje</h3>
              <p>
                {dueReviewCount === 1
                  ? '1 exercício que você resolveu há uma semana ou mais.'
                  : `${dueReviewCount} exercícios que você resolveu há uma semana ou mais.`}
              </p>
              <button type="button" className="study-primary" onClick={onOpenReview}>
                Revisar
              </button>
            </div>
          </section>
        ) : null}

        <section className="profile-card study-mistakes">
          <img src={mistakesArt} alt="" />
          <div>
            <h3>Seus erros</h3>
            <p>
              As posições das suas partidas analisadas em que havia algo melhor, para
              treinar até resolver.
            </p>
            <button type="button" className="study-primary" onClick={onOpenMistakes}>
              Ver erros
            </button>
          </div>
        </section>

        <section className="profile-card study-recommended">
          <h3>Recomendado para você</h3>
          {note === null ? null : <p className="panel-section-note">{note}</p>}
          {suggestions.map(({ lesson, reason }) => {
            const percent = percentOf([lesson]);
            return (
              <button
                key={lesson.id}
                type="button"
                className="study-suggestion"
                onClick={() => onOpen(lesson.id)}
              >
                <span className="study-badge">
                  <img src={TRACK_BADGES[lesson.track]} alt="" />
                </span>
                <span className="study-name">
                  <strong>{lesson.title}</strong>
                  {reason === null ? null : <small>{reason}</small>}
                </span>
                <span className="study-percent">{percent}%</span>
                <ProgressBar
                  value={percent}
                  max={100}
                  label={`Exercícios de ${lesson.title}`}
                />
                <Icon name="chevron" />
              </button>
            );
          })}
        </section>

        <PatternsCard patterns={patterns} reading={reading} onOpen={onOpen} />

        {(Object.keys(TRACK_LABELS) as Track[]).map((track) => {
          const lessons = LESSONS.filter((lesson) => lesson.track === track);
          const total = percentOf(lessons);
          return (
            <section key={track} className="profile-card study-track">
              <header>
                <img src={TRACK_ART[track]} alt="" />
                <div>
                  <h3>{TRACK_LABELS[track]}</h3>
                  <p>{DESCRIPTIONS[track]}</p>
                </div>
              </header>
              <p>
                <strong>{total}%</strong> concluído
              </p>
              <ProgressBar value={total} max={100} label={TRACK_LABELS[track]} />
              <ul>
                {lessons.map((lesson) => {
                  const percent = percentOf([lesson]);
                  return (
                    <li key={lesson.id}>
                      <button type="button" onClick={() => onOpen(lesson.id)}>
                        <img
                          src={percent === 100 ? done : todo}
                          alt={percent === 100 ? 'Concluída' : 'Pendente'}
                        />
                        <span className="study-name">{lesson.title}</span>
                        <span className="study-percent">{percent}%</span>
                        <Icon name="chevron" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
