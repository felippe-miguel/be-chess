/**
 * Decisao pura de "o que sincronizar" com o servidor, dado o historico local
 * e o ultimo ply que o servidor confirmou (ADR-008 — nao mora no efeito do
 * React, mora aqui, testavel em Node puro).
 */

export type SyncAction =
  | { kind: 'append'; moves: { uci: string; expectedPly: number }[] }
  | { kind: 'truncate'; fromPly: number }
  | { kind: 'nothing' };

/**
 * Compara o historico local com o ultimo ply confirmado pelo servidor e diz
 * o que fazer. `localUcis` sao os lances locais em ordem.
 *
 * - Mais lances locais que `syncedPly`: `append` com um item por ply
 *   faltante, em ordem, cada um com o `expectedPly` correto.
 * - Menos lances locais que `syncedPly` (desfazer): `truncate` com
 *   `fromPly = localUcis.length + 1`.
 * - Mesma quantidade: `nothing`.
 */
export function resolveSync(localUcis: readonly string[], syncedPly: number): SyncAction {
  if (localUcis.length > syncedPly) {
    const moves = localUcis.slice(syncedPly).map((uci, index) => ({
      uci,
      expectedPly: syncedPly + index + 1,
    }));
    return { kind: 'append', moves };
  }
  if (localUcis.length < syncedPly) {
    return { kind: 'truncate', fromPly: localUcis.length + 1 };
  }
  return { kind: 'nothing' };
}
