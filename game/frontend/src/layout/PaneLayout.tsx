import type { CSSProperties, ReactNode } from 'react';
import { HEADER_HEIGHT } from '../components/canvasRect';

export type PaneRect = { x: number; y: number; width: number; height: number };

/** Native room height used when rounding the integer zoom scale. */
export const ROOM_SCALE_BASE_H = 360;

/**
 * Pane rectangles that tile the area below the header with no empty band.
 * A single full-bleed pane covers viewportWidth × (viewportHeight − headerHeight).
 */
export function paneRects(input: {
  viewportWidth: number;
  viewportHeight: number;
  headerHeight: number;
}): PaneRect[] {
  const { viewportWidth, viewportHeight, headerHeight } = input;
  return [
    {
      x: 0,
      y: headerHeight,
      width: viewportWidth,
      height: Math.max(0, viewportHeight - headerHeight),
    },
  ];
}

/** Integer room scale: floor(availableHeight / 360), minimum 1. */
export function roomScale(availableHeight: number): number {
  return Math.max(1, Math.floor(availableHeight / ROOM_SCALE_BASE_H));
}

const paneContainerStyle: CSSProperties = {
  height: 'calc(100dvh - var(--header-h))',
  minHeight: 0,
  boxSizing: 'border-box',
};

/**
 * Fills the viewport below the header. Sets --header-h so children can use the same band.
 */
export function PaneLayout({
  headerHeight = HEADER_HEIGHT,
  children,
  style,
}: {
  headerHeight?: number;
  children?: ReactNode;
  style?: CSSProperties;
}) {
  return (
    <div
      data-testid="pane-layout"
      style={
        {
          '--header-h': `${headerHeight}px`,
          ...paneContainerStyle,
          ...style,
        } as CSSProperties
      }
    >
      {children}
    </div>
  );
}
