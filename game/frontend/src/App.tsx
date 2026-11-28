import { useEffect, useState } from 'react';
import { GameScreen } from './components/GameScreen';
import { IntroScreen } from './components/IntroScreen';
import { useUiStore } from './store/uiStore';
import { useGame } from './runtime/useGame';
import { themeVariables } from './theme/cssVariables';

export { describeRoundError } from './lib/roundError';

export default function App() {
  // Mounts the game store (hydrates the saved state); the overlay reads what it needs from the stores.
  useGame();
  const [begun, setBegun] = useState(false);

  useEffect(() => {
    void useUiStore.getState().loadRound();
  }, []);

  // One wrapper for both states so the surfaces never remount when the intro hands over to the game.
  // display: contents keeps the wrapper out of the layout.
  return (
    <div className="contents" style={themeVariables}>
      {begun ? <GameScreen /> : <IntroScreen onBegin={() => setBegun(true)} />}
    </div>
  );
}
