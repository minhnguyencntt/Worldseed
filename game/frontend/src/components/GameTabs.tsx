import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import { notifySession } from '../runtime/sessionAutosave';
import { EventLogTab } from './EventLogTab';
import { InventoryTab } from './InventoryTab';
import { bodyTextStyle } from '../theme/fonts';

type GameTabName = 'inventory' | 'log';

// Tab text and surface colours are the theme CSS variables the App root sets from the
// shared surface tokens (the same names StoryPanel uses). No colour literal lives here.
const tabStyle = { color: 'var(--theme-text)', backgroundColor: 'var(--theme-surface)' } as const;

// The selected tab lives in the session store (openTab), so a reload opens on the saved tab.
// Renders only the selected content. Inventory and log data are read from the shared game store.
export function GameTabs() {
  const openTab = useSessionStore((s) => s.openTab);
  const selected: GameTabName = openTab === 'log' ? 'log' : 'inventory';
  const selectTab = (tab: GameTabName) => {
    useSessionStore.getState().setSession({ openTab: tab });
    notifySession();
  };
  const state = useGameStore((s) => s.state);
  const inventory = state?.inventory ?? [];
  const history = state?.history ?? [];

  return (
    <>
      <div role="tablist" data-ui-block="tabs" style={{ position: 'static' }}>
        <button
          role="tab"
          id="inventory"
          aria-selected={selected === 'inventory'}
          style={{ ...tabStyle, ...bodyTextStyle }}
          onClick={() => selectTab('inventory')}
        >
          Inventory
        </button>
        <button
          role="tab"
          id="log"
          aria-selected={selected === 'log'}
          style={{ ...tabStyle, ...bodyTextStyle }}
          onClick={() => selectTab('log')}
        >
          Log
        </button>
      </div>
      <div role="tabpanel" style={tabStyle}>
        {selected === 'inventory' ? (
          <InventoryTab inventory={inventory} />
        ) : (
          <EventLogTab entries={history} />
        )}
      </div>
    </>
  );
}
