import { useEffect } from 'react';
import { GameScreen } from './components/GameScreen';
import { IntroScreen } from './components/IntroScreen';
import { notifySession } from './runtime/sessionAutosave';
import { useUiStore } from './store/uiStore';
import { useSessionStore } from './store/sessionStore';
import { useGame } from './runtime/useGame';
import type { CSSProperties } from 'react';
import { themeVariables } from './theme/cssVariables';
import { frameCssVariables } from './theme/frameStyle';

export { describeRoundError } from './lib/roundError';

export default function App() {
  // Mounts the game store (hydrates the saved state and the session store from readSession);
  // the overlay reads what it needs from the stores.
  useGame();
  const started = useSessionStore((s) => s.started);

  useEffect(() => {
    void useUiStore.getState().loadRound();
  }, []);

  // One wrapper for both states so the surfaces never remount when the intro hands over to the game.
  // display: contents keeps the wrapper out of the layout.
  return (
    <div className="contents" style={{ ...themeVariables, ...(frameCssVariables() as CSSProperties) }}>
      {started ? (
        <GameScreen />
      ) : (
        <IntroScreen
          onBegin={() => {
            useSessionStore.setState({ started: true });
            notifySession();
          }}
        />
      )}
    </div>
  );
}
