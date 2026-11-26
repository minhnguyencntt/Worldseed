import { useEffect, useState, type CSSProperties } from 'react';
import { GameScreen } from './components/GameScreen';
import { IntroScreen } from './components/IntroScreen';
import { useUiStore } from './store/uiStore';
import { useGame } from './runtime/useGame';
import { surfaceColors } from './theme';

export { describeRoundError } from './lib/roundError';

// Theme variables set on the App root so every surface (intro, header, story panel, object overlay)
// reads its colours from the theme barrel before it renders.
const themeVariables = {
  '--theme-surface': surfaceColors.storyPanel.background,
  '--theme-surfaceRaised': surfaceColors.header.background,
  '--theme-text': surfaceColors.storyPanel.text,
  '--theme-textMuted': surfaceColors.storyPanel.textMuted,
  '--theme-accent': surfaceColors.storyPanel.accent,
  '--theme-accentText': surfaceColors.storyPanel.accentText,
  '--theme-object-overlay-surface': surfaceColors.objectOverlay.background,
  '--theme-object-overlay-text': surfaceColors.objectOverlay.text,
  '--theme-object-overlay-text-accent': surfaceColors.objectOverlay.textAccent,
} as CSSProperties;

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
