/** O indice da ala de estudos: os proprios erros, o recomendado e as trilhas. */
import athena from '../../assets/study/athena-books.png';
import crown from '../../assets/study/crown.png';
import done from '../../assets/study/done.png';
import endgamesArt from '../../assets/study/endgames.png';
import matesArt from '../../assets/study/mates.png';
import mistakesArt from '../../assets/study/mistakes.png';
import tacticsArt from '../../assets/study/tactics.png';
import todo from '../../assets/study/todo.png';
import knight from '../../assets/pieces/wN.png';
import rook from '../../assets/pieces/wR.png';
import { Icon } from '../ui/Icon.js';
import { ProgressBar } from '../ui/ProgressBar.js';
import { LESSONS, TRACK_LABELS, type Lesson, type Track } from './lessons.js';
import type { Recommendation } from './recommend.js';

const TRACKS: Readonly<
  Record<Track, { art: string; badge: string; description: string }>
> = {
  mates: {
    art: matesArt,
    badge: crown,
    description: 'Aprenda os padrões essenciais de mate.',
  },
  tactics: {
    art: tacticsArt,
    badge: knight,
    description: 'Reconheça ideias táticas e ganhe material.',
  },
  endgames: {
    art: endgamesArt,
    badge: rook,
    description: 'Técnica e planos para converter vantagens.',
  },
};

interface StudyHubProps {
  suggestions: readonly Recommendation[];
  /** Por que nenhuma sugestao tem motivo; `null` quando alguma tem. */
  note: string | null;
  /** Percentual resolvido do conjunto de licoes. */
  percentOf(lessons: readonly Lesson[]): number;
  onOpen(item: string): void;
  onOpenMistakes(): void;
}

export function StudyHub({
  suggestions,
  note,
  percentOf,
  onOpen,
  onOpenMistakes,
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
                  <img src={TRACKS[lesson.track].badge} alt="" />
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

        {(Object.keys(TRACK_LABELS) as Track[]).map((track) => {
          const lessons = LESSONS.filter((lesson) => lesson.track === track);
          const total = percentOf(lessons);
          return (
            <section key={track} className="profile-card study-track">
              <header>
                <img src={TRACKS[track].art} alt="" />
                <div>
                  <h3>{TRACK_LABELS[track]}</h3>
                  <p>{TRACKS[track].description}</p>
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
