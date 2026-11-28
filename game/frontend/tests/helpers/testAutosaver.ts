import { createAutosaver, setActiveAutosaver, type Autosaver } from '../../src/runtime/sessionAutosave';
import { buildSnapshot } from '../../src/runtime/sessionSnapshot';
import { useGameStore } from '../../src/store/gameStore';
import { useSessionStore } from '../../src/store/sessionStore';
import { useUiStore } from '../../src/store/uiStore';

/**
 * Registers the real autosaver the same way main.tsx does, so setState changes reach
 * the session write path under test. The collector mirrors main.tsx's wiring.
 * Call disposeTestAutosaver in afterEach.
 */
export function registerTestAutosaver(): Autosaver {
  const autosaver = createAutosaver({
    collect: () => {
      const session = useSessionStore.getState();
      const state = useGameStore.getState().state;
      if (state === null) {
        throw new Error('No game state to save');
      }
      return buildSnapshot({
        started: session.started,
        boy: session.boy,
        storyLog: session.storyLog,
        story: session.story,
        openTab: session.openTab,
        panelCollapsed: session.panelCollapsed,
        soundEnabled: useUiStore.getState().soundEnabled,
        state,
      });
    },
  });
  setActiveAutosaver(autosaver);
  return autosaver;
}

export function disposeTestAutosaver(autosaver: Autosaver): void {
  autosaver.dispose();
  setActiveAutosaver(null);
}
