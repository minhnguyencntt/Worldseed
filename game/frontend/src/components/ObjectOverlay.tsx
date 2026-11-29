import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getSceneView } from '@game/engine/scene';
import { useActiveObject } from '../lib/useActiveObject';
import { handleMenuKey } from '../phaser/menuKeys';
import { scene, sceneSpec } from '../runtime/content';
import { performObjectAction } from '../runtime/objectActions';
import { markOverlayAction } from '../runtime/overlayEcho';
import { play } from '../runtime/sfx';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { actionGroupRect } from '../lib/anchor';
import { storyPanelPlacement } from '../layout/storyPanelPlacement';
import { labelAnchor, type Rect } from '../ui-layout/labelAnchor';
import { Button } from './ui/button';
import { storyPanelRect, HEADER_HEIGHT } from './canvasRect';
import { ROOM_W, ROOM_H, ROOM_FRAME_BORDER_PX, ROOM_OBJECT_SIZES, spriteBounds } from '../layout/roomLayout';
import { Frame } from './ui/Frame';
import { fonts, fontSizes } from '../theme';
import { FRAME_KIT } from '../art/uiFrames';

const PLAQUE_FRAME = FRAME_KIT.find((f) => f.id === 'ui/frame-plaque')!;
const ACTION_GROUP_WIDTH = 200;
const ACTION_GROUP_HEIGHT = 40;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Colour values stay on the shared theme. This overlay only names the CSS variables
// the App root sets from those tokens.
const objectOverlayThemeStyles = {
  label: { color: 'var(--theme-object-overlay-text-accent)' },
  panel: { backgroundColor: 'var(--theme-object-overlay-surface)' },
  button: {
    backgroundColor: 'var(--theme-object-overlay-surface)',
    color: 'var(--theme-object-overlay-text)',
  },
} as const;

// Name plaque above the object's top edge and its action buttons below the bottom edge, both anchored to the canvas.
export function ObjectOverlay() {
  const layout = useUiStore((s) => s.canvasLayout);
  const state = useGameStore((s) => s.state);
  const { activeId, focusFirst } = useActiveObject();
  const firstButtonRef = useRef<HTMLButtonElement>(null);
  const theme = objectOverlayThemeStyles;
  // The label's rendered size is measured after layout so labelAnchor can keep it inside the canvas.
  const [labelSize, setLabelSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (focusFirst) firstButtonRef.current?.focus();
  }, [focusFirst, activeId]);

  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="object-label"]');
    if (!el) return;
    if (el.offsetWidth !== labelSize.width || el.offsetHeight !== labelSize.height) {
      setLabelSize({ width: el.offsetWidth, height: el.offsetHeight });
    }
  });

  // Whether the object menu is open, as seen on the previous render; the menu-close sound checks it.
  const menuOpenRef = useRef(false);
  // menu-open plays once when activeId goes from null to non-null.
  useEffect(() => {
    const isOpen = activeId !== null;
    if (isOpen && !menuOpenRef.current && useUiStore.getState().soundEnabled) play('menu-open');
    menuOpenRef.current = isOpen;
  }, [activeId]);

  if (state === null || !activeId || !layout) return null;

  const view = getSceneView(state, scene);
  const object = view.find((o) => o.id === activeId);
  const spec = sceneSpec.objects.find((o) => o.id === activeId);
  if (!object || !spec) return null;

  // The integer-zoom canvas rect the room is drawn in, and the object's sprite bounds scaled into it.
  const z = layout.zoom / layout.dpr;
  const canvasRect: Rect = { x: layout.left, y: layout.top, width: ROOM_W * z, height: ROOM_H * z };
  const b = spriteBounds(spec.position, { x: 0, y: 0 }, spec.scale, ROOM_OBJECT_SIZES[spec.asset]);
  const objectRect: Rect = { x: layout.left + b.x * z, y: layout.top + b.y * z, width: b.width * z, height: b.height * z };
  // Same placement GameLayout computes, with the same header height GameLayout uses. The sheet
  // starts expanded — GameLayout does not read a collapsed flag.
  const placement = storyPanelPlacement(window.innerWidth, window.innerHeight);
  const panelInViewport = storyPanelRect({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    headerHeight: HEADER_HEIGHT,
    placement: placement.kind,
    sheetHeight: placement.kind === 'bottom-sheet' ? placement.expandedHeight : 0,
  });
  const storyPanelInCanvas: Rect = {
    x: panelInViewport.x - canvasRect.x,
    y: panelInViewport.y - canvasRect.y,
    width: panelInViewport.width,
    height: panelInViewport.height,
  };
  const labelPosition = labelAnchor(objectRect, canvasRect, storyPanelInCanvas, labelSize);
  const labelRect: Rect = { x: labelPosition.x, y: labelPosition.y, width: labelSize.width, height: labelSize.height };
  const groupRect = actionGroupRect(
    labelRect,
    { width: ACTION_GROUP_WIDTH, height: ACTION_GROUP_HEIGHT },
    null,
    canvasRect,
  );

  // The menu wrapper stays inside the framed room rect scaled by zoom.
  const minLeft = canvasRect.x + ROOM_FRAME_BORDER_PX;
  const minTop = canvasRect.y + ROOM_FRAME_BORDER_PX;
  const maxLeft = Math.max(minLeft, canvasRect.x + ROOM_W * z - ACTION_GROUP_WIDTH);
  const maxTop = Math.max(minTop, canvasRect.y + ROOM_H * z - ACTION_GROUP_HEIGHT);
  const menuLeft = clamp(groupRect.x, minLeft, maxLeft);
  const menuTop = clamp(groupRect.y, minTop, maxTop);

  const announcement = `${object.name}. Actions: ${object.actions.map((action) => action.label).join(', ')}`;

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <Frame
        kind="plaque"
        className="pointer-events-none fixed z-20 px-3 py-1 font-pixel text-sf-sm"
        style={{ left: labelPosition.x, top: labelPosition.y, ...theme.label, width: `${PLAQUE_FRAME.w}px`, whiteSpace: 'nowrap', overflow: 'visible' }}
        data-testid="object-label"
      >
        {object.name.toUpperCase()}
      </Frame>
      <Frame
        kind="panel"
        className="fixed z-20 flex gap-2 p-2"
        style={{ left: menuLeft, top: menuTop, ...theme.panel }}
        role="menu"
        data-testid="object-actions"
        data-ui-block="menu"
        onKeyDown={(e) => {
          // Enter or Space on an action button clicks it once here; stopping the key keeps the Phaser keydown from walking the object and running the action again.
          if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
          handleMenuKey(e.key);
        }}
      >
        {object.actions.map((action, index) => (
          <Button
            key={`${action.id}-${index}`}
            ref={index === 0 ? firstButtonRef : undefined}
            variant="frame"
            style={{ ...theme.button, fontFamily: fonts.display, fontSize: fontSizes.display.sm }}
            aria-label={`${action.label} ${object.name}`}
            onClick={(e) => { e.stopPropagation(); markOverlayAction(); performObjectAction(object.id, action.id); }}
          >
            {action.label.toUpperCase()}
          </Button>
        ))}
      </Frame>
    </>
  );
}
