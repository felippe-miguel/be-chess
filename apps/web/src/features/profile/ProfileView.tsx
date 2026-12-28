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
import type { ClassificationMode } from '../review/moveLabel.js';
import { playerNames } from '../stats/stats.js';
import { AppearancePicker } from '../theme/AppearancePicker.js';
import { AccountEditor } from './AccountEditor.js';
import { ClassificationModePicker } from './ClassificationModePicker.js';
import { Avatar } from '../ui/Avatar.js';
import { Icon, type IconName } from '../ui/Icon.js';
import { loadPlayerGames } from './loadGames.js';
import { PlayerStats } from './PlayerStats.js';
import { RatingSection } from './RatingSection.js';

interface ProfileViewProps {
  client: ApiClient;
  playerId: string;
  account: AccountDto;
  /** Presente so no proprio perfil. */
  owner?: {
    onAccountChange(account: AccountDto): void;
    onSignedOut(): void;
    classificationMode: ClassificationMode;
    onClassificationModeChange(mode: ClassificationMode): void;
  };
  onOpenGame(id: string): void;
}

type ProfileTab = 'profile' | 'settings';

const TABS: readonly { id: ProfileTab; label: string; icon: IconName }[] = [
  { id: 'profile', label: 'Perfil', icon: 'user' },
  { id: 'settings', label: 'Configuração', icon: 'sliders' },
];

type Loaded = { details: PlayerDetailsDto; games: GameDto[] } | { error: string } | null;

export function ProfileView({
  client,
  playerId,
  account,
  owner,
  onOpenGame,
}: ProfileViewProps) {
  const [loaded, setLoaded] = useState<Loaded>(null);
  // Quem ainda nao escolheu um nome cai direto onde se escolhe.
  const [tab, setTab] = useState<ProfileTab>(
    owner !== undefined && account.displayName === null ? 'settings' : 'profile',
  );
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
    <div className="history-view history-view-wide">
      {owner === undefined ? null : (
        <div className="side-tabs" role="tablist" aria-label="Seções do perfil">
          {TABS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === tab}
              className={id === tab ? 'side-tab side-tab-active' : 'side-tab'}
              onClick={() => {
                setTab(id);
              }}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </div>
      )}

      {owner !== undefined && tab === 'settings' ? (
        <>
          <AccountEditor
            client={client}
            account={account}
            suggestions={playerNames(data?.games ?? [])}
            onChange={owner.onAccountChange}
          />
          <AppearancePicker />
          <ClassificationModePicker
            mode={owner.classificationMode}
            onChange={owner.onClassificationModeChange}
          />
        </>
      ) : (
        <>
          {shown === undefined ? null : (
            <section className="profile-card profile-top">
              <div className="profile-hero">
                <Avatar name={shown.name} avatarUrl={shown.avatarUrl} />
                <div className="profile-hero-text">
                  <h2>{shown.name}</h2>
                  {shown.bio === null ? null : <p className="profile-bio">{shown.bio}</p>}
                  {playerId === account.id ? null : (
                    <a
                      className="button-link profile-action"
                      href={routeToHash({ name: 'compare', a: account.id, b: playerId })}
                    >
                      Comparar comigo
                    </a>
                  )}
                  {owner === undefined ? null : (
                    <button type="button" className="profile-action" onClick={logout}>
                      <Icon name="logout" />
                      Sair
                    </button>
                  )}
                </div>
              </div>
              {data === null ? null : (
                <RatingSection details={data.details} onOpenGame={onOpenGame} />
              )}
            </section>
          )}

          {logoutError !== null ? (
            <p className="history-row-error">{logoutError}</p>
          ) : null}
          {loaded === null ? <p className="history-empty">Carregando...</p> : null}
          {loaded !== null && 'error' in loaded ? (
            <p className="history-row-error">{loaded.error}</p>
          ) : null}

          {data === null || shown === undefined ? null : (
            <PlayerStats
              games={data.games}
              viewerId={account.id}
              owner={shown}
              onOpenGame={onOpenGame}
            />
          )}
        </>
      )}
    </div>
  );
}
