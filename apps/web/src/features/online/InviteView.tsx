/** Quem abre um link de convite ve a proposta e aceita (`#/convite/:codigo`). */
import { useEffect, useState } from 'react';

import { ApiError, type ApiClient, type InviteDto } from '../../services/api.js';
import { describeTimeControl } from '../game/timeControl.js';

interface InviteViewProps {
  client: ApiClient;
  code: string;
  onOpenOnline(id: string): void;
  onBack(): void;
}

const INVALID =
  'Este convite nao vale mais: nao existe, ja foi aceito por outra pessoa ou foi cancelado.';
const OFFLINE = 'Nao foi possivel falar com o servidor.';

export function InviteView({ client, code, onOpenOnline, onBack }: InviteViewProps) {
  const [invite, setInvite] = useState<InviteDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function load(): Promise<void> {
      const found = await client.findInvite(code);
      if (found === null) {
        if (active) {
          setError(INVALID);
        }
        return;
      }
      // So participante le a partida: o proprio convite, ou um ja aceito.
      const mine = await client.findGame(found.gameId);
      if (!active) {
        return;
      }
      if (mine === null) {
        setInvite(found);
      } else {
        onOpenOnline(found.gameId);
      }
    }
    load().catch(() => {
      if (active) {
        setError(OFFLINE);
      }
    });
    return () => {
      active = false;
    };
  }, [client, code]);

  function accept(): void {
    setBusy(true);
    client.acceptInvite(code).then(
      (accepted) => {
        onOpenOnline(accepted.game.id);
      },
      (failure: unknown) => {
        setBusy(false);
        setInvite(null);
        setError(
          failure instanceof ApiError
            ? failure.status === 404
              ? INVALID
              : failure.message
            : OFFLINE,
        );
      },
    );
  }

  return (
    <div className="history-view account-view">
      <header className="history-header">
        <h2>Convite</h2>
        <button type="button" onClick={onBack}>
          Voltar ao jogo
        </button>
      </header>

      {error !== null ? <p className="history-row-error">{error}</p> : null}
      {error === null && invite === null ? (
        <p className="history-empty">Carregando...</p>
      ) : null}
      {invite !== null ? (
        <div className="account-card">
          <p>
            <strong>{invite.inviter.name}</strong> convidou voce para uma partida.
          </p>
          <p>
            Voce joga de {invite.inviteeColor === 'w' ? 'brancas' : 'pretas'} ·{' '}
            {describeTimeControl(invite.timeControl)}
          </p>
          <button type="button" disabled={busy} onClick={accept}>
            Aceitar e jogar
          </button>
        </div>
      ) : null}
    </div>
  );
}
