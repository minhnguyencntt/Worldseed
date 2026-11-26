import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { EventLogTab } from './EventLogTab';
import { InventoryTab } from './InventoryTab';

type GameTabName = 'inventory' | 'log';

// Tab text and surface colours are the theme CSS variables the App root sets from the
// shared surface tokens (the same names StoryPanel uses). No colour literal lives here.
const tabStyle = { color: 'var(--theme-text)', backgroundColor: 'var(--theme-surface)' } as const;

// Holds the selected tab in local state and renders only the selected content.
// Inventory and log data are read from the shared game store, as StoryPanel does.
export function GameTabs() {
  const [selected, setSelected] = useState<GameTabName>('inventory');
  const state = useGameStore((s) => s.state);
  const inventory = state?.inventory ?? [];
  const history = state?.history ?? [];

  return (
    <>
      <div role="tablist">
        <button
          role="tab"
          id="inventory"
          aria-selected={selected === 'inventory'}
          style={tabStyle}
          onClick={() => setSelected('inventory')}
        >
          Inventory
        </button>
        <button
          role="tab"
          id="log"
          aria-selected={selected === 'log'}
          style={tabStyle}
          onClick={() => setSelected('log')}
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
