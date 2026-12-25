/**
 * Raiz da aplicacao: dona da rota (ADR-015) e do `ApiClient`, criado uma
 * unica vez e repassado por prop para as telas — nenhuma delas cria o seu
 * proprio cliente HTTP.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { AccountView } from './features/account/AccountView.js';
import { GamesHistoryView } from './features/history/GamesHistoryView.js';
import { ProfileView } from './features/profile/ProfileView.js';
import { CompareView } from './features/players/CompareView.js';
import { PlayersView } from './features/players/PlayersView.js';
import { NavMenu } from './features/navigation/NavMenu.js';
import { useHashRoute } from './features/navigation/useHashRoute.js';
import { GameView } from './features/game/GameView.js';
import { InviteView } from './features/online/InviteView.js';
import { OnlineGameView } from './features/online/OnlineGameView.js';
import { opensInOnlineView } from './features/online/onlineSync.js';
import { StudyView } from './features/study/StudyView.js';
import { ThemeContext } from './features/theme/ThemeContext.js';
import {
  readAppearance,
  resolveAppearance,
  writeAppearance,
  type Appearance,
} from './features/theme/themes.js';
import { createApiClient, type AccountDto } from './services/api.js';
import { clearActiveGameId, writeActiveGameId } from './services/activeGame.js';
import { adoptLegacyName } from './services/legacyName.js';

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

  const [localAppearance, setLocalAppearance] = useState(readAppearance);
  const appearance = resolveAppearance(account ?? null, localAppearance);

  // A copia local vale depois de sair e para quem joga sem conta.
  useEffect(() => {
    if (account) {
      writeAppearance(appearance);
      setLocalAppearance(appearance);
    }
  }, [appearance.boardTheme, appearance.pieceSet]);

  function changeAppearance(patch: Partial<Appearance>): void {
    const next = { ...appearance, ...patch };
    setLocalAppearance(next);
    writeAppearance(next);
    if (account) {
      setAccount({ ...account, ...patch });
      // Falhou: segue valendo neste navegador.
      client.updateProfile(patch).catch(() => undefined);
    }
  }

  function signIn(signedIn: AccountDto): Promise<void> {
    return adoptLegacyName(client, signedIn).then(setAccount);
  }

  useEffect(() => {
    client
      .me()
      .then((found) => {
        if (found === null) {
          setAccount(null);
        } else {
          void signIn(found);
        }
      })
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
  // para a partida local continuar retomavel. Partida de outros tambem nao.
  function openSavedGame(id: string, from: string | null = null): void {
    const replace = route.name === 'savedGame' || route.name === 'online';
    void client
      .findGame(id)
      .catch(() => undefined)
      .then((found) => {
        if (found === null || found?.game.viewerRole === 'spectator') {
          navigate({ name: 'watch', id, from }, { replace });
          return;
        }
        if (found !== undefined && opensInOnlineView(found.game)) {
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

  // Quem ja tem conta nao precisa do link de cadastro.
  useEffect(() => {
    if (route.name === 'signup' && account) {
      navigate({ name: 'game' }, { replace: true });
    }
  }, [route, account]);

  function openProfile(): void {
    navigate({ name: 'profile' });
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

  function screen(current: AccountDto | null): ReactNode {
    // Fora o jogo local, tudo e da conta: sem ela, cai na tela de entrar. O
    // endereco fica, entao o convite reaparece depois do login.
    if (route.name !== 'game' && current === null) {
      return (
        <AccountView
          client={client}
          {...(route.name === 'signup' ? { signupCode: route.code } : {})}
          {...(route.name === 'invite' ? { gameInviteCode: route.code } : {})}
          onSignedIn={(signedIn) => {
            // Navegar antes da conta deixaria o jogo montar sem sessao.
            void signIn(signedIn).then(() => {
              if (route.name === 'profile') {
                navigate({ name: 'game' });
              }
            });
          }}
        />
      );
    }

    if (current !== null) {
      switch (route.name) {
        case 'invite':
          return (
            <InviteView
              key={route.code}
              client={client}
              code={route.code}
              onOpenOnline={openOnlineGame}
            />
          );
        case 'online':
          return (
            <OnlineGameView
              key={route.id}
              client={client}
              gameId={route.id}
              accountId={current.id}
              onOpenGame={openSavedGame}
              onOpenOnline={openOnlineGame}
            />
          );
        case 'profile':
          return (
            <ProfileView
              key="own"
              client={client}
              playerId={current.id}
              account={current}
              owner={{
                onAccountChange: setAccount,
                onSignedOut: () => {
                  clearActiveGameId();
                  setAccount(null);
                  navigate({ name: 'game' });
                },
              }}
              onOpenGame={(id) => openSavedGame(id, current.id)}
            />
          );
        case 'player':
          return (
            <ProfileView
              key={route.id}
              client={client}
              playerId={route.id}
              account={current}
              onOpenGame={(id) => openSavedGame(id, route.id)}
            />
          );
        case 'study':
          return <StudyView client={client} account={current} />;
        case 'players':
          return <PlayersView client={client} />;
        case 'compare':
          return (
            <CompareView
              key={`${route.a}-${route.b}`}
              client={client}
              a={route.a}
              b={route.b}
              onOpenGame={(id) => openSavedGame(id, route.a)}
            />
          );
        case 'history':
          return (
            <GamesHistoryView
              client={client}
              onOpenGame={openSavedGame}
              onActiveGameDeleted={handleActiveGameDeleted}
            />
          );
        default:
          break;
      }
    }

    const watch = route.name === 'watch' ? route : null;
    return (
      <GameView
        key={watch === null ? gameViewKey : `watch-${watch.id}`}
        client={client}
        signedIn={current !== null}
        accountId={current?.id ?? null}
        onOpenOnline={openOnlineGame}
        onSignIn={openProfile}
        {...(watch === null ? {} : { watch: { id: watch.id, from: watch.from } })}
      />
    );
  }

  return (
    <ThemeContext.Provider value={{ ...appearance, change: changeAppearance }}>
      <NavMenu current={route.name} signedIn={account !== null} />
      {screen(account)}
    </ThemeContext.Provider>
  );
}
