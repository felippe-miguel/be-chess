/** "12." para lance das brancas, "12..." para as pretas — convencao do PGN. */
export function moveNumberLabel(ply: number): string {
  const moveNumber = Math.ceil(ply / 2);
  return ply % 2 === 1 ? `${moveNumber}. ` : `${moveNumber}... `;
}
