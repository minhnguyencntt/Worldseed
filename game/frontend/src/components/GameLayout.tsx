import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type Phaser from 'phaser';
import { themeVariables } from '../theme/cssVariables';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import type { StoryLogEntry } from '../runtime/sessionSnapshot';
import { PANE_BREAKPOINT_PX } from './headerMetrics';
import { JournalPane, type JournalEvent } from './JournalPane';
import { GameTabs, type GameTabName } from './GameTabs';
import { InventoryTab } from './InventoryTab';
import { PhaserHost } from './PhaserHost';
import './gameLayout.css';

// Fills the space left under a tab bar; the child is absolutely positioned so a scrolling list inside it has a height.
const fillStyle: CSSProperties = { position: 'relative', flex: 1, minHeight: 0 };
const fillChildStyle: CSSProperties = { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' };

const MOBILE_TABS: readonly GameTabName[] = ['story', 'log', 'inventory'];
const DESKTOP_TABS: readonly GameTabName[] = ['log', 'inventory'];

// Stable fallback so the store selector returns the same reference while no game state exists.
const NO_ITEMS: string[] = [];

// Story history entries are saved without a time. Each one is stamped in memory when it first appears.
function toJournalEvents(storyLog: readonly StoryLogEntry[], seenAt: Map<number, number>): JournalEvent[] {
  return storyLog.map((entry, index) => {
    if (!seenAt.has(index)) seenAt.set(index, Date.now());
    const isDialogue = entry.speaker.trim() !== '';
    return {
      kind: isDialogue ? 'dialogue' : 'action',
      at: new Date(seenAt.get(index)!).toISOString(),
      text: isDialogue ? `${entry.speaker}: ${entry.text}` : entry.text,
    };
  });
}

// Sizing is CSS (gameLayout.css) and Phaser Scale.FIT: a 100dvh column of header, game box and panes,
// with the panes in a side column from 768 px. Below 768 px one pane shows at a time, chosen by tabs.
export function GameLayout({
  header,
  scene,
  story,
  scenes,
}: {
  header?: ReactNode;
  /** Overlays drawn over the game box. */
  scene: ReactNode;
  story: ReactNode;
  /** Phaser scenes for the game created in the game box. */
  scenes?: Phaser.Types.Scenes.SceneType[];
  /** @deprecated Ignored. The journal and inventory tabs are rendered by the layout. */
  inventoryLog?: ReactNode;
}) {
  const gameBoxRef = useRef<HTMLDivElement>(null);
  const seenAtRef = useRef(new Map<number, number>());
  const [wide, setWide] = useState(() => window.innerWidth >= PANE_BREAKPOINT_PX);
  // A restored session that had the Log tab open starts there; otherwise the mobile layout opens on the story.
  const [active, setActive] = useState<GameTabName>(() => (useSessionStore.getState().openTab === 'log' ? 'log' : 'story'));
  const storyLog = useSessionStore((s) => s.storyLog);
  const journalEvents = useMemo(() => toJournalEvents(storyLog, seenAtRef.current), [storyLog]);
  const inventory = useGameStore((s) => s.state?.inventory ?? NO_ITEMS);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth >= PANE_BREAKPOINT_PX);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const storyDialog = (
    <div data-testid="story-dialog" className="sf-dialog sf-frame-panel" style={{ ...themeVariables, width: '100%', maxWidth: '100%', maxHeight: 'none', overflow: 'auto', padding: 0, border: 'none' }}>
      {story}
    </div>
  );

  // Desktop journal/inventory pane: the Journey log when it is active, otherwise the Inventory (the story is always shown there).
  const desktopActive: GameTabName = active === 'log' ? 'log' : 'inventory';
  const pane = (name: GameTabName) =>
    name === 'log' ? <JournalPane events={journalEvents} /> : <InventoryTab inventory={inventory} />;

  return (
    <div data-testid="game-layout" className="game-layout bg-sf-ink-1" style={themeVariables}>
      <div data-testid="header-slot" className="game-header" style={themeVariables}>
        {header}
      </div>
      <main data-testid="game-box" ref={gameBoxRef} className="game-box">
        <PhaserHost parent={gameBoxRef} scenes={scenes} />
        {scene}
      </main>
      {wide ? (
        <div data-testid="side-column" className="game-panes">
          <div style={{ flex: '0 1 auto', minHeight: 0, overflow: 'auto' }}>{storyDialog}</div>
          <GameTabs tabs={DESKTOP_TABS} active={desktopActive} onChange={setActive} />
          <div style={fillStyle}>
            <div style={fillChildStyle}>{pane(desktopActive)}</div>
          </div>
        </div>
      ) : (
        <div className="game-panes">
          <GameTabs tabs={MOBILE_TABS} active={active} onChange={setActive} />
          <div style={fillStyle}>
            <div style={fillChildStyle}>{active === 'story' ? storyDialog : pane(active)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
