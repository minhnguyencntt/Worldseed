import { useEffect, useState, type ReactNode } from 'react';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { themeVariables } from '../theme/cssVariables';
import { HEADER_HEIGHT } from './canvasRect';

export function GameLayout({
  header,
  scene,
  story,
}: {
  header?: ReactNode;
  scene: ReactNode;
  story: ReactNode;
}) {
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const placement = storyPanelPlacement(viewport.width, viewport.height);
  // Header slot: exactly HEADER_HEIGHT tall; the header node (HeaderOverlay) fills it.
  const headerSlot = (
    <div data-testid="header-slot" className="relative" style={{ ...themeVariables, height: HEADER_HEIGHT, flex: '0 0 auto' }}>
      {header}
    </div>
  );

  if (placement.kind === 'docked') {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1">
        <div className="flex h-full w-full flex-row">
          <div data-testid="room-slot" className="flex-1 min-h-0 min-w-0">
            <main className="relative h-full w-full">{headerSlot}{scene}</main>
          </div>
          {story}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1">
      <div className="flex h-full w-full flex-col">
        <div data-testid="room-slot" className="flex-1 min-h-0 min-w-0">
          <main className="relative h-full w-full">{headerSlot}{scene}</main>
        </div>
        <div className="shrink-0">{story}</div>
      </div>
    </div>
  );
}
