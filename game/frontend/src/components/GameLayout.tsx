import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { themeVariables } from '../theme/cssVariables';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import type { StoryLogEntry } from '../runtime/sessionSnapshot';
import { HEADER_HEIGHT, PANE_BREAKPOINT_PX, sheetHeightFor, storyPanelRect, type Rect } from './canvasRect';
import { EventLogTab, type JournalEvent } from './EventLogTab';
import { GameTabs, type GameTabName } from './GameTabs';
import { InventoryTab } from './InventoryTab';

function paneStyle(r: Rect) {
  return { position: 'absolute' as const, left: r.x, top: r.y, width: r.width, height: r.height };
}

// Fills the space left under a tab bar; the child is absolutely positioned so a scrolling list inside it has a height.
const fillStyle: CSSProperties = { position: 'relative', flex: 1, minHeight: 0 };
const fillChildStyle: CSSProperties = { position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' };

const MOBILE_TABS: readonly GameTabName[] = ['story', 'log', 'inventory'];
const DESKTOP_TABS: readonly GameTabName[] = ['log', 'inventory'];

// Stable fallback so the store selector returns the same reference while no game state exists.
const NO_ITEMS: string[] = [];

// Story history entries are not timed, so each one gets a timestamp from its position: later entries are newer.
const LOG_EPOCH_MS = Date.UTC(2000, 0, 1);
const LOG_STEP_MS = 1000;

function toJournalEvents(storyLog: readonly StoryLogEntry[]): JournalEvent[] {
  return storyLog.map((entry, index) => {
    const isDialogue = entry.speaker.trim() !== '';
    return {
      kind: isDialogue ? 'dialogue' : 'action',
      at: new Date(LOG_EPOCH_MS + index * LOG_STEP_MS).toISOString(),
      text: isDialogue ? `${entry.speaker}: ${entry.text}` : entry.text,
    };
  });
}

// Pane rectangles come from canvasRect.ts. The scene keeps window coordinates (PhaserHost and the
// object overlay place the canvas in window space), so it fills the window and the room pane is
// the canvas rect inside it. Header on top; story and inventory/log panes in the side column at
// 768 px and wider; below 768 px one pane at a time shows under the room, full width, chosen by tabs.
// The `inventoryLog` prop is no longer rendered: the layout supplies the journal and inventory itself.
export function GameLayout({
  header,
  scene,
  story,
}: {
  header?: ReactNode;
  scene: ReactNode;
  story: ReactNode;
  /** @deprecated Ignored. The journal and inventory tabs are rendered by the layout. */
  inventoryLog?: ReactNode;
}) {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  // A restored session that had the Log tab open starts there; otherwise the mobile layout opens on the story.
  const [active, setActive] = useState<GameTabName>(() =>
    useSessionStore.getState().openTab === 'log' ? 'log' : 'story',
  );
  const storyLog = useSessionStore((s) => s.storyLog);
  const journalEvents = useMemo(() => toJournalEvents(storyLog), [storyLog]);
  const inventory = useGameStore((s) => s.state?.inventory ?? NO_ITEMS);
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const { width: viewportWidth, height: viewportHeight } = viewport;
  const mobile = viewportWidth < PANE_BREAKPOINT_PX;
  const panes = storyPanelRect({
    viewportWidth,
    viewportHeight,
    headerHeight: HEADER_HEIGHT,
    placement: mobile ? 'bottom-sheet' : 'docked',
    sheetHeight: sheetHeightFor(viewportWidth, viewportHeight),
  });

  const storyDialog = (
    <div
      data-testid="story-dialog"
      className="sf-dialog sf-frame-panel mx-auto"
      style={{
        ...themeVariables,
        width: '100%',
        height: '100%',
        maxWidth: '100%',
        maxHeight: 'none',
        overflow: 'auto',
        padding: 0,
        border: 'none',
      }}
    >
      {story}
    </div>
  );

  // Desktop journal/inventory pane: the Journey log when it is active, otherwise the Inventory (the story tab is not a desktop tab).
  const desktopActive: GameTabName = active === 'log' ? 'log' : 'inventory';

  return (
    <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1" style={themeVariables}>
      <main className="absolute inset-0">{scene}</main>
      <div
        data-testid="header-slot"
        className="absolute left-0 top-0"
        style={{ ...themeVariables, width: viewportWidth, height: HEADER_HEIGHT }}
      >
        {header}
      </div>
      <div data-testid="story-pane" style={paneStyle(panes.story)}>
        {mobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <GameTabs tabs={MOBILE_TABS} active={active} onChange={setActive} />
            <div style={fillStyle}>
              <div style={fillChildStyle}>
                {active === 'story' && storyDialog}
                {active === 'log' && <EventLogTab events={journalEvents} />}
                {active === 'inventory' && <InventoryTab inventory={inventory} />}
              </div>
            </div>
          </div>
        ) : (
          storyDialog
        )}
      </div>
      {!mobile && (
        <div
          data-testid="inventory-log-pane"
          style={{ ...paneStyle(panes.inventory), display: 'flex', flexDirection: 'column' }}
        >
          <GameTabs tabs={DESKTOP_TABS} active={desktopActive} onChange={setActive} />
          <div style={fillStyle}>
            <div style={fillChildStyle}>
              {desktopActive === 'log' ? <EventLogTab events={journalEvents} /> : <InventoryTab inventory={inventory} />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
