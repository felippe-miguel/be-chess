/** O sinal que diz o tom de uma etiqueta sem depender da cor. */
import type { InsightTone } from './insights.js';

const MARKS: Readonly<Record<InsightTone, { mark: string; name: string }>> = {
  good: { mark: '✓', name: 'Ponto positivo' },
  bad: { mark: '✕', name: 'Ponto de atenção' },
  neutral: { mark: '•', name: 'Observação' },
};

export function InsightMark({ tone }: { tone: InsightTone }) {
  return (
    <span className="insight-mark" role="img" aria-label={MARKS[tone].name}>
      {MARKS[tone].mark}
    </span>
  );
}
