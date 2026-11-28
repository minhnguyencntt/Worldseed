import { useEffect, useState, type ReactNode } from 'react';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';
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
  // The story sits in a centred sf-dialog. Its own frame comes from the story panel inside,
  // so the wrapper only sets the width and drops the dialog's height cap and padding.
  const storyDialog = (
    <div
      data-testid="story-dialog"
      className="sf-dialog sf-frame-panel mx-auto"
      style={{
        ...themeVariables,
        width: placement.kind === 'docked' ? DOCKED_PANEL_WIDTH_PX : '100%',
        maxWidth: '100%',
        maxHeight: 'none',
        overflow: 'visible',
        padding: 0,
        border: 'none',
      }}
    >
      {story}
    </div>
  );
  // Header slot: exactly HEADER_HEIGHT tall; the header node (HeaderOverlay) fills it.
  const headerSlot = (
    <div data-testid="header-slot" className="relative" style={{ ...themeVariables, height: HEADER_HEIGHT, flex: '0 0 auto' }}>
      {header}
    </div>
  );

  if (placement.kind === 'docked') {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1">
        <div
          className="flex h-full w-full flex-row [&>*:not([data-testid=room-slot])]:w-[var(--docked-w)] [&>*:not([data-testid=room-slot])]:shrink-0 [&>*:not([data-testid=room-slot])]:max-w-full [&>*:not([data-testid=room-slot])]:overflow-visible"
          style={{ ...themeVariables, ['--docked-w' as string]: `${DOCKED_PANEL_WIDTH_PX}px` }}
        >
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
        <div className="shrink-0">{storyDialog}</div>
      </div>
    </div>
  );
}
