/**
 * O rotulo que a tela mostra para um lance: a categoria classica ou a do modo
 * Mentor (ADR-058). So dados e tipos; quem decide a categoria do Mentor e
 * `mentor.ts`.
 */
import {
  CLASSIFICATION_DISPLAY,
  type ClassificationDisplay,
  type MoveClassification,
} from './classification.js';

export type ClassificationMode = 'classic' | 'mentor';

export type MentorCategory = 'legendary' | 'outstanding' | 'solid' | 'slip' | 'disaster';

/** O Mentor conserva do classico o melhor lance e a teoria: ambos ensinam algo. */
export type MentorLabel = MentorCategory | 'best' | 'book';

export type MoveLabel = MoveClassification | MentorCategory;

export const MENTOR_DISPLAY: Readonly<Record<MentorCategory, ClassificationDisplay>> = {
  legendary: { phrase: 'é lendário', label: 'Lendário', isMistake: false },
  outstanding: { phrase: 'é excelente', label: 'Excelente', isMistake: false },
  solid: { phrase: 'é sólido', label: 'Sólido', isMistake: false },
  slip: { phrase: 'é um deslize', label: 'Deslize', isMistake: true },
  disaster: { phrase: 'é um desastre', label: 'Desastre', isMistake: true },
};

export const LABEL_DISPLAY: Readonly<Record<MoveLabel, ClassificationDisplay>> = {
  ...CLASSIFICATION_DISPLAY,
  ...MENTOR_DISPLAY,
};
