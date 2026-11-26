import { useEffect, useState, type ReactNode } from 'react';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { Frame } from './ui/Frame';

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

  if (placement.kind === 'docked') {
    return (
      <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1">
        <div className="flex h-full w-full flex-row">
          <div data-testid="room-slot" className="flex-1 min-h-0 min-w-0">
            <main className="relative h-full w-full">{header}{scene}</main>
          </div>
          {story}
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-full overflow-hidden bg-sf-ink-1"><main className="absolute inset-0">{header}{scene}</main><div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-4"><Frame kind="panel" className="sf-dialog pointer-events-auto" data-testid="story-dialog">{story}</Frame></div></div>
  );
}
