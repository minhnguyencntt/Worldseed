import { useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { createGame } from '../phaser/createGame';
import { canvasRect, computeZoom, HEADER_HEIGHT, sheetHeightFor } from './canvasRect';
import { loadFonts } from '../theme/loadFonts';
import { useUiStore } from '../store/uiStore';
import { ROOM_FRAME_BORDER_PX } from '../layout/roomLayout';
import { Frame } from './ui/Frame';

export interface PhaserHostProps {
  scenes?: Phaser.Types.Scenes.SceneType[];
}

// The canvas rectangle for the current window: whole-number zoom, centred in the room pane.
function computeRoomRect() {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  return canvasRect({
    viewportWidth,
    viewportHeight,
    headerHeight: HEADER_HEIGHT,
    placement: viewportWidth >= 768 ? 'docked' : 'bottom-sheet',
    sheetHeight: sheetHeightFor(viewportWidth, viewportHeight),
  });
}

function computeSlot() {
  const rect = computeRoomRect();
  return {
    left: rect.x - ROOM_FRAME_BORDER_PX,
    top: rect.y - ROOM_FRAME_BORDER_PX,
    width: rect.width + 2 * ROOM_FRAME_BORDER_PX,
    height: rect.height + 2 * ROOM_FRAME_BORDER_PX,
    canvasWidth: rect.width,
    canvasHeight: rect.height,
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
      const z = computeZoom({ width: Math.max(0, container.clientWidth), height: Math.max(0, container.clientHeight) });
      return Number.isFinite(z) && z >= 1 ? z : 1;
    };

    const reportLayout = () => {
      const r = container.getBoundingClientRect();
      useUiStore.getState().setCanvasLayout({
        left: r.left + ROOM_FRAME_BORDER_PX,
        top: r.top + ROOM_FRAME_BORDER_PX,
        zoom: currentZoom(),
        dpr: window.devicePixelRatio,
      });
    };

    // The canvas CSS box is the canvasRect output, drawn without smoothing so pixels stay crisp.
    const styleCanvas = () => {
      const canvas = container.querySelector<HTMLCanvasElement>('canvas');
      if (!canvas) return;
      const r = computeRoomRect();
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      canvas.style.imageRendering = 'pixelated';
    };

    const applyZoom = () => {
      const game = gameRef.current;
      if (!game) return;
      game.scale.setZoom(currentZoom());
      game.scale.refresh();
      styleCanvas();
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

    void loadFonts().then(() => {
      if (cancelled || gameRef.current) return;
      gameRef.current = createGame(container, scenes ?? [], currentZoom());
      styleCanvas();
      reportLayout();
    });
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(applyZoom);
      observer.observe(slotEl);
    } else {
      window.addEventListener('resize', applyZoom);
      removeResizeFallback = () => window.removeEventListener('resize', applyZoom);
    }
    watchDpr();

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
      className="absolute"
      style={{
        left: `${slot.left}px`,
        top: `${slot.top}px`,
        width: `${slot.width}px`,
        height: `${slot.height}px`,
      }}
      data-testid="phaser-host"
    >
      {/* Phaser's canvas is drawn pixel-for-pixel: no smoothing on the room canvas inside this host. */}
      <style>{'[data-testid="phaser-host"] canvas { image-rendering: pixelated; }'}</style>
      <Frame
        kind="panel"
        data-room-frame
        data-testid="room-frame"
        className="box-border h-full w-full"
        style={{
          width: `${slot.width}px`,
          height: `${slot.height}px`,
          borderWidth: `${ROOM_FRAME_BORDER_PX}px`,
        }}
      >
        <div
          ref={containerRef}
          className="h-full w-full"
          style={{
            width: `${slot.canvasWidth}px`,
            height: `${slot.canvasHeight}px`,
            imageRendering: 'pixelated',
          }}
        />
      </Frame>
    </div>
  );
}
