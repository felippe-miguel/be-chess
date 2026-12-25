/**
 * Raiz da aplicacao: dona da rota (ADR-015) e do `ApiClient`, criado uma
 * unica vez e repassado por prop para as telas — nenhuma delas cria o seu
 * proprio cliente HTTP.
 */
import { useEffect, useRef, useState } from 'react';

import { AccountView } from './features/account/AccountView.js';
import { GamesHistoryView } from './features/history/GamesHistoryView.js';
import { ProfileView } from './features/profile/ProfileView.js';
import { useHashRoute } from './features/navigation/useHashRoute.js';
import { GameView } from './features/game/GameView.js';
import { InviteView } from './features/online/InviteView.js';
import { OnlineGameView } from './features/online/OnlineGameView.js';
import { opensInOnlineView } from './features/online/onlineSync.js';
import { createApiClient, type AccountDto } from './services/api.js';
import { clearActiveGameId, writeActiveGameId } from './services/activeGame.js';

export function App() {
  // Criado uma unica vez: `useRef` so avalia o inicializador na primeira
  // renderizacao, entao o cliente HTTP (e o `playerId` que ele resolve) nao
  // e recriado a cada render.
  const clientRef = useRef(createApiClient());
  const client = clientRef.current;

  const { route, navigate } = useHashRoute();

  // Incrementada toda vez que uma partida salva precisa ser carregada no
  // `GameView` ja montado. O efeito de boot do `GameView` que chama
  // `resumeActiveGame()` roda uma unica vez por montagem (ver GameView.tsx);
  // trocar a `key` forca o React a desmontar e remontar o componente, o que
  // dispara aquele boot de novo para a partida que acabamos de marcar como
  // ativa. Sem isso, abrir uma partida salva com o `GameView` ja na tela nao
  // teria nenhum efeito visivel. Nao e um acidente — e o mecanismo por tras
  // de `openSavedGame`.
  const [gameViewKey, setGameViewKey] = useState(0);

  // `undefined` enquanto a sessao e consultada: o boot do `GameView` precisa
  // saber se ha conta antes de decidir o que retomar.
  const [account, setAccount] = useState<AccountDto | null | undefined>(undefined);

  useEffect(() => {
    client
      .me()
      .then(setAccount)
      .catch(() => {
        setAccount(null);
      });
  }, [client]);

  function openOnlineGame(id: string): void {
    // Saindo de um endereco de passagem, o "voltar" nao deve cair nele.
    // Tambem de uma online para a revanche: voltar a antiga so traria de novo.
    const replace =
      route.name === 'savedGame' || route.name === 'invite' || route.name === 'online';
    navigate({ name: 'online', id }, { replace });
  }

  // Online nao terminada vai para a tela propria e nao toca na partida ativa,
  // para a partida local continuar retomavel.
  function openSavedGame(id: string): void {
    void client
      .findGame(id)
      .catch(() => null)
      .then((found) => {
        if (found !== null && opensInOnlineView(found.game)) {
          openOnlineGame(id);
          return;
        }
        writeActiveGameId(id);
        navigate({ name: 'game' }, { replace: route.name === 'savedGame' });
        setGameViewKey((value) => value + 1);
      });
  }

  // Trata o caso de a rota `savedGame` chegar direto pela URL (o usuario
  // colou `#/partidas/<id>`): mesmo tratamento de `openSavedGame` — grava o
  // id como ativo, troca a rota para `game` e remonta o `GameView`.
  useEffect(() => {
    if (route.name === 'savedGame') {
      openSavedGame(route.id);
    }
  }, [route]);

  function openHistory(): void {
    navigate({ name: 'history' });
  }

  function backToGame(): void {
    navigate({ name: 'game' });
  }

  // Exclusao da partida ativa: sem partida ativa, o boot do `GameView` cai
  // no jogo novo em vez de retomar uma partida que acabou de ser apagada —
  // por isso a `key` tambem e trocada aqui, pelo mesmo mecanismo de
  // `openSavedGame`.
  function handleActiveGameDeleted(): void {
    clearActiveGameId();
    setGameViewKey((value) => value + 1);
  }

  if (account === undefined || route.name === 'savedGame') {
    return <p className="history-empty">Carregando...</p>;
  }

  // Historico, perfil e multiplayer sao da conta: sem ela, caem na tela de
  // entrar. O endereco fica, entao o convite reaparece depois do login.
  if (route.name !== 'game' && account === null) {
    return (
      <AccountView
        client={client}
        onSignedIn={(signedIn) => {
          setAccount(signedIn);
          if (route.name === 'profile') {
            backToGame();
          }
        }}
        onBack={backToGame}
      />
    );
  }

  if (route.name === 'invite') {
    return (
      <InviteView
        key={route.code}
        client={client}
        code={route.code}
        onOpenOnline={openOnlineGame}
        onBack={backToGame}
      />
    );
  }

  if (route.name === 'online' && account !== null) {
    return (
      <OnlineGameView
        key={route.id}
        client={client}
        gameId={route.id}
        accountId={account.id}
        onOpenGame={openSavedGame}
        onOpenOnline={openOnlineGame}
        onBack={backToGame}
        onOpenHistory={openHistory}
      />
    );
  }

  if (route.name === 'profile' && account !== null) {
    return (
      <ProfileView
        client={client}
        account={account}
        onSignedOut={() => {
          clearActiveGameId();
          setAccount(null);
          backToGame();
        }}
        onOpenGame={openSavedGame}
        onOpenHistory={openHistory}
        onBack={backToGame}
      />
    );
  }

  if (route.name === 'history') {
    return (
      <GamesHistoryView
        client={client}
        onOpenGame={openSavedGame}
        onBack={backToGame}
        onOpenProfile={() => {
          navigate({ name: 'profile' });
        }}
        onActiveGameDeleted={handleActiveGameDeleted}
      />
    );
  }

  return (
    <GameView
      key={gameViewKey}
      client={client}
      signedIn={account !== null}
      accountId={account?.id ?? null}
      onOpenOnline={openOnlineGame}
      onOpenHistory={openHistory}
      onOpenProfile={() => {
        navigate({ name: 'profile' });
      }}
    />
  );
}
