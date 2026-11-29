import { useEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { createGame } from '../phaser/createGame';
import { computeZoom } from '../phaser/config';
import { loadFonts } from '../theme/loadFonts';
import { useUiStore } from '../store/uiStore';
import { canvasRect } from './canvasRect';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';

export interface PhaserHostProps {
  scenes?: Phaser.Types.Scenes.SceneType[];
}

// GameLayout passes no header height (the header is an overlay at top-0), and the
// story panel starts expanded, so its expanded height is the sheet the canvas gives up.
function computeRect() {
  const placement = storyPanelPlacement(window.innerWidth, window.innerHeight);
  return canvasRect({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    headerHeight: 0,
    placement: placement.kind === 'docked' ? 'docked' : 'bottom-sheet',
    sheetHeight: placement.kind === 'docked' ? 0 : placement.expandedHeight,
  });
}

export function PhaserHost({ scenes }: PhaserHostProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Phaser.Game | null>(null);
  const [rect, setRect] = useState(() => computeRect());

  useEffect(() => {
    const onResize = () => setRect(computeRect());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let observer: ResizeObserver | null = null;
    let dprQuery: MediaQueryList | null = null;
    const canWatchDpr = typeof window.matchMedia === 'function';

    const currentZoom = () => {
      const raw = computeZoom({ width: container.clientWidth, height: container.clientHeight });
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

      observer = new ResizeObserver(applyZoom);
      observer.observe(container);
      watchDpr();
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      unwatchDpr();
      gameRef.current?.destroy(true);
      gameRef.current = null;
    };
    // Mount-once: one game instance per host, destroyed on unmount.
  }, []);

  return (
    <div
      ref={containerRef}
      className="h-full w-full"
      style={{ width: `${rect.width}px`, height: `${rect.height}px` }}
      data-testid="phaser-host"
    />
  );
}
