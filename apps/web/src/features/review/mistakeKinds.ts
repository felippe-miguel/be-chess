/** Tipos de erro que vao no resumo da analise. As chaves sao gravadas: nao mudar. */
export const MISTAKE_KINDS = {
  'hanging-piece': 'Peça sem defesa',
  fork: 'Garfo',
  pin: 'Cravada',
  skewer: 'Raio X',
  'discovered-attack': 'Ataque descoberto',
  'trapped-piece': 'Peça presa',
  promotion: 'Promoção do adversário',
  'lost-material': 'Perda de material',
  'allowed-mate': 'Permitiu mate',
  'missed-mate': 'Mate perdido',
  'missed-win': 'Ganho perdido',
  stalemate: 'Afogamento',
  positional: 'Posicional',
  other: 'Outros',
} as const;

export type MistakeKind = keyof typeof MISTAKE_KINDS;

export function mistakeLabel(kind: string): string {
  return (MISTAKE_KINDS as Record<string, string>)[kind] ?? kind;
}
