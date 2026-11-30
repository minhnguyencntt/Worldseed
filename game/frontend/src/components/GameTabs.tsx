import { Button } from './ui/button';
import { bodyTextStyle } from '../theme/fonts';

export type GameTabName = 'story' | 'log' | 'inventory';

const LABEL: Record<GameTabName, string> = {
  story: 'Story',
  log: 'Journey log',
  inventory: 'Inventory',
};

export interface GameTabsProps {
  tabs: readonly GameTabName[];
  active: GameTabName;
  onChange: (tab: GameTabName) => void;
}

// A row of tabs, each 44 px tall. The layout decides which tabs appear and what the active one shows.
export function GameTabs({ tabs, active, onChange }: GameTabsProps) {
  return (
    <div role="tablist" data-ui-block="tabs" style={{ display: 'flex', gap: 8, minHeight: 44 }}>
      {tabs.map((t) => (
        <Button
          key={t}
          role="tab"
          variant="tab"
          aria-selected={active === t}
          onClick={() => onChange(t)}
          data-selected={active === t}
          style={{
            ...bodyTextStyle,
            height: 44,
            minWidth: 44,
            flex: '1 1 0',
            color: active === t ? '#ffd76a' : '#f4ead5',
            backgroundColor: active === t ? '#2a1d4a' : 'transparent',
          }}
        >
          {LABEL[t]}
        </Button>
      ))}
    </div>
  );
}
