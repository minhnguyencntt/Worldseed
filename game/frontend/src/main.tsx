import { createRoot } from 'react-dom/client';
import App from './App';
import { AdminApp } from './components/AdminApp';
import { createAutosaver, setActiveAutosaver } from './runtime/sessionAutosave';
import { buildSnapshot } from './runtime/sessionSnapshot';
import { useGameStore } from './store/gameStore';
import { useSessionStore } from './store/sessionStore';
import { useUiStore } from './store/uiStore';
import '@fontsource/press-start-2p/400.css';
import '@fontsource/vt323/400.css';
import './styles.css';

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

useGameStore.getState().hydrate();
useGameStore.subscribe(() => autosaver.notify());
useSessionStore.subscribe(() => autosaver.notify());
useUiStore.subscribe(() => autosaver.notify());

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}
createRoot(rootEl).render(window.location.hash.startsWith('#/admin') ? <AdminApp /> : <App />);
