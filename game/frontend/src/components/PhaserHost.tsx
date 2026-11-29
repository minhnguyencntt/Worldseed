import { useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { createGame } from '../phaser/createGame';
import { computeZoom } from '../phaser/config';
import { loadFonts } from '../theme/loadFonts';
import { useUiStore } from '../store/uiStore';
import { HEADER_HEIGHT } from './canvasRect';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { DOCKED_PANEL_WIDTH_PX } from '../layout/storyPanelLayout';
import { ROOM_FRAME_BORDER_PX } from '../layout/roomLayout';
import { Frame } from './ui/Frame';

export interface PhaserHostProps {
  scenes?: Phaser.Types.Scenes.SceneType[];
}

// Full room slot (before frame border). Matches the pre-frame canvasRect slot so the
// host fills the room area; canvasRect.ts then centres the integer-zoomed canvas inside.
function computeSlot() {
  const placement = storyPanelPlacement(window.innerWidth, window.innerHeight);
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const sheetHeight = placement.kind === 'docked' ? 0 : placement.expandedHeight;
  const availableHeight = Math.max(0, viewportHeight - HEADER_HEIGHT);
  if (placement.kind === 'docked') {
    return {
      width: Math.max(0, viewportWidth - DOCKED_PANEL_WIDTH_PX),
      height: availableHeight,
    };
  }
  return {
    width: viewportWidth,
    height: Math.max(0, availableHeight - sheetHeight),
  };
}

export function PhaserHost({ scenes }: PhaserHostProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const [slot, setSlot] = useState(() => computeSlot());

  useEffect(() => {
    const onResize = () => setSlot(computeSlot());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const slotEl = slotRef.current;
    if (!container || !slotEl) return;

    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let removeResizeFallback: (() => void) | null = null;
    let dprQuery: MediaQueryList | null = null;
    const canWatchDpr = typeof window.matchMedia === 'function';

    const currentZoom = () => {
      const raw = computeZoom({
        width: Math.max(0, slotEl.clientWidth - 2 * ROOM_FRAME_BORDER_PX),
        height: Math.max(0, slotEl.clientHeight - 2 * ROOM_FRAME_BORDER_PX),
      });
      return Number.isFinite(raw) ? raw : 1;
    };

    const reportLayout = () => {
      const r = container.getBoundingClientRect();
      useUiStore.getState().setCanvasLayout({ left: r.left, top: r.top, zoom: currentZoom(), dpr: window.devicePixelRatio });
    };

    const applyZoom = () => {
      const game = gameRef.current;
      if (!game) return;
      game.scale.setZoom(currentZoom());
      game.scale.refresh();
      reportLayout();
    };

    const unwatchDpr = () => {
      dprQuery?.removeEventListener('change', onDprChange);
      dprQuery = null;
    };
    const watchDpr = () => {
      if (!canWatchDpr) return;
      dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      dprQuery.addEventListener('change', onDprChange);
    };
    const onDprChange = () => {
      unwatchDpr();
      applyZoom();
      watchDpr();
    };

    void (async () => {
      await loadFonts();
      if (cancelled || !containerRef.current) return;

      if (gameRef.current === null) {
        gameRef.current = createGame(container, scenes ?? [], currentZoom());
      }
      reportLayout();

      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(applyZoom);
        observer.observe(slotEl);
      } else {
        window.addEventListener('resize', applyZoom);
        removeResizeFallback = () => window.removeEventListener('resize', applyZoom);
      }
      watchDpr();
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      removeResizeFallback?.();
      unwatchDpr();
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
    // Mount-once: one game instance per host, destroyed on unmount.
  }, []);

  return (
    <div
      ref={slotRef}
      className="h-full w-full"
      style={{ width: `${slot.width}px`, height: `${slot.height}px` }}
      data-testid="phaser-host"
    >
      <Frame
        kind="panel"
        data-room-frame
        className="box-border h-full w-full"
        style={{ padding: ROOM_FRAME_BORDER_PX }}
      >
        <div ref={containerRef} className="h-full w-full" />
      </Frame>
    </div>
  );
}
