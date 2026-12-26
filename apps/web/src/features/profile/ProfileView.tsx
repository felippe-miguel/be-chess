/**
 * Perfil de um jogador: o meu (com edicao) ou o de outro, em modo leitura.
 */
import { useEffect, useState } from 'react';

import type {
  AccountDto,
  ApiClient,
  GameDto,
  PlayerDetailsDto,
} from '../../services/api.js';
import { routeToHash } from '../navigation/route.js';
import { playerNames } from '../stats/stats.js';
import { AppearancePicker } from '../theme/AppearancePicker.js';
import { AccountEditor } from './AccountEditor.js';
import { Avatar } from '../ui/Avatar.js';
import { loadPlayerGames } from './loadGames.js';
import { PlayerStats } from './PlayerStats.js';
import { RatingSection } from './RatingSection.js';

interface ProfileViewProps {
  client: ApiClient;
  playerId: string;
  account: AccountDto;
  /** Presente so no proprio perfil. */
  owner?: { onAccountChange(account: AccountDto): void; onSignedOut(): void };
  onOpenGame(id: string): void;
}

type Loaded = { details: PlayerDetailsDto; games: GameDto[] } | { error: string } | null;

export function ProfileView({
  client,
  playerId,
  account,
  owner,
  onOpenGame,
}: ProfileViewProps) {
  const [loaded, setLoaded] = useState<Loaded>(null);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([client.findPlayer(playerId), loadPlayerGames(client, playerId)]).then(
      ([details, games]) => {
        if (active) {
          setLoaded(
            details === null ? { error: 'Jogador não encontrado.' } : { details, games },
          );
        }
      },
      () => {
        if (active) {
          setLoaded({ error: 'Não foi possível carregar o perfil.' });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [client, playerId]);

  function logout(): void {
    client.logout().then(
      () => owner?.onSignedOut(),
      () => {
        setLogoutError('Não foi possível sair.');
      },
    );
  }

  const data = loaded !== null && 'details' in loaded ? loaded : null;
  // No meu perfil a conta esta mais atualizada que a resposta carregada.
  const shown = owner === undefined ? data?.details.player : account;

  return (
    <div className="history-view">
      <header className="history-header">
        <h2>{owner === undefined ? 'Jogador' : 'Perfil'}</h2>
        {owner === undefined ? null : (
          <button type="button" onClick={logout}>
            Sair
          </button>
        )}
      </header>

      {logoutError !== null ? <p className="history-row-error">{logoutError}</p> : null}
      {loaded === null ? <p className="history-empty">Carregando...</p> : null}
      {loaded !== null && 'error' in loaded ? (
        <p className="history-row-error">{loaded.error}</p>
      ) : null}

      {shown === undefined ? null : (
        <section className="profile-card profile-user">
          <Avatar name={shown.name} avatarUrl={shown.avatarUrl} />
          <div>
            <strong>{shown.name}</strong>
            {shown.bio === null ? null : <p className="profile-bio">{shown.bio}</p>}
          </div>
          {playerId === account.id ? null : (
            <a
              className="button-link"
              href={routeToHash({ name: 'compare', a: account.id, b: playerId })}
            >
              Comparar comigo
            </a>
          )}
        </section>
      )}

      {owner === undefined ? null : (
        <>
          <AccountEditor
            client={client}
            account={account}
            suggestions={playerNames(data?.games ?? [])}
            onChange={owner.onAccountChange}
          />
          <AppearancePicker />
        </>
      )}

      {data === null || shown === undefined ? null : (
        <>
          <RatingSection details={data.details} onOpenGame={onOpenGame} />
          <PlayerStats
            games={data.games}
            viewerId={account.id}
            owner={shown}
            onOpenGame={onOpenGame}
          />
        </>
      )}
    </div>
  );
}
