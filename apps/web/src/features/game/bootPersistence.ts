/**
 * Decisao pura do efeito de boot de `GameView`: dado o status da API e se a
 * retomada ja aconteceu, decide o que fazer com a retomada da partida ativa.
 *
 * Extraido depois de um bug em que `'give-up'` era tratado como estado FINAL
 * (o efeito marcava `bootHandledRef.current = true` mesmo com a API offline).
 * Isso fazia um `apiStatus === 'offline'` transitorio (por exemplo, durante a
 * inicializacao, antes do primeiro `fetch` de `/api/v1/health` responder)
 * abandonar a retomada para sempre: quando a API ficava `online` pouco depois,
 * o efeito nao rodava de novo porque `bootHandledRef` ja estava `true`, e a
 * partida parava de ser salva. `'give-up'` NAO e final: e apenas "nada a
 * fazer agora"; um `online` posterior ainda deve decidir `'resume'`.
 */

export type ApiStatus = 'checking' | 'online' | 'offline';

/**
 * - `wait`: nao faz nada agora (ainda verificando, ou a retomada ja aconteceu)
 * - `resume`: tenta retomar a partida ativa
 * - `give-up`: desiste de retomar AGORA, sem travar: um `online` posterior
 *   ainda decide `resume`
 */
export type BootDecision = 'wait' | 'resume' | 'give-up';

export function decideBoot(status: ApiStatus, alreadyResumed: boolean): BootDecision {
  if (alreadyResumed) {
    return 'wait';
  }
  if (status === 'checking') {
    return 'wait';
  }
  if (status === 'online') {
    return 'resume';
  }
  return 'give-up';
}
