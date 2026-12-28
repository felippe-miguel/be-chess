/** As etiquetas do lance no cartao do mago. */
import { INSIGHTS, type Insight } from './insights.js';
import { InsightMark } from './InsightMark.js';
import { DROP_MS } from './typing.js';

/** Quantas cabem no cartao; a lista completa fica em "Sobre este lance". */
export const MAX_CHIPS = 3;

/** Avisa qual etiqueta esta apontada; `null` quando se sai dela. */
export type OnPoint = (id: string | null) => void;

/** So a etiqueta com destaque recebe foco: o toque tambem precisa alcanca-la. */
export function pointable({ id, highlight }: Insight, onPoint: OnPoint) {
  if (highlight === undefined) {
    return {};
  }
  const enter = () => {
    onPoint(id);
  };
  const leave = () => {
    onPoint(null);
  };
  return {
    tabIndex: 0,
    onMouseEnter: enter,
    onMouseLeave: leave,
    onFocus: enter,
    onBlur: leave,
  };
}

export function InsightChips({
  insights,
  delay,
  onPoint,
}: {
  insights: readonly Insight[];
  /** Quando a primeira cai, em ms; as outras caem em seguida, uma a uma. */
  delay: number;
  onPoint: OnPoint;
}) {
  return (
    // Sempre no DOM, com altura reservada: a tela nao pula entre os lances.
    <ul className="insight-chips">
      {insights.slice(0, MAX_CHIPS).map((insight, index) => {
        const { id, text } = insight;
        const definition = INSIGHTS[id];
        return definition === undefined ? null : (
          <li
            key={id}
            className={`insight-chip insight-${definition.tone} coach-drop`}
            style={{ animationDelay: `${String(delay + index * DROP_MS)}ms` }}
            title={text}
            {...pointable(insight, onPoint)}
          >
            <InsightMark tone={definition.tone} />
            {definition.label}
          </li>
        );
      })}
    </ul>
  );
}
