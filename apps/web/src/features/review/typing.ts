/** O tempo da entrada dos vereditos: o selo cai e o texto e digitado. Puro. */

/** Queda do selo; igual a duracao de `.coach-drop`. */
export const DROP_MS = 180;
export const CHAR_MS = 8;

/** Quando cada trecho comeca a ser digitado e quando o ultimo acaba, em ms. */
export function typingSchedule(
  from: number,
  texts: readonly string[],
): { starts: number[]; end: number } {
  let end = from + DROP_MS;
  const starts = texts.map((text) => {
    const start = end;
    end += Array.from(text).length * CHAR_MS;
    return start;
  });
  return { starts, end };
}
