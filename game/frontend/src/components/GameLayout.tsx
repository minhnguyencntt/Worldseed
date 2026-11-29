import { useEffect, useState, type ReactNode } from 'react';
import { themeVariables } from '../theme/cssVariables';
import { HEADER_HEIGHT, PANE_BREAKPOINT_PX, sheetHeightFor, storyPanelRect, type Rect } from './canvasRect';

function paneStyle(r: Rect) {
  return { position: 'absolute' as const, left: r.x, top: r.y, width: r.width, height: r.height };
}

// Pane rectangles come from canvasRect.ts. The scene keeps window coordinates (PhaserHost and the
// object overlay place the canvas in window space), so it fills the window and the room pane is
// the canvas rect inside it. Header on top; story and inventory/log panes in the side column at
// 768 px and wider; below 768 px only the story pane shows under the room, full width.
export function GameLayout({
  header,
  scene,
  story,
  inventoryLog,
}: {
  header?: ReactNode;
  scene: ReactNode;
  story: ReactNode;
  inventoryLog?: ReactNode;
}) {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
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
      </div>
      {!mobile && inventoryLog !== undefined && (
        <div data-testid="inventory-log-pane" style={paneStyle(panes.inventory)}>
          {inventoryLog}
        </div>
      )}
    </div>
  );
}
