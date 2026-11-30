import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type Phaser from 'phaser';
import { getSceneView } from '@game/engine/scene';
import { useActiveObject } from '../lib/useActiveObject';
import { handleMenuKey } from '../phaser/menuKeys';
import { scene, sceneSpec } from '../runtime/content';
import { performObjectAction } from '../runtime/objectActions';
import { markOverlayAction } from '../runtime/overlayEcho';
import { play } from '../runtime/sfx';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { phaserToReact } from '../phaser/events';
import { actionGroupRect } from '../lib/anchor';
import { labelAnchor, type Rect } from '../ui-layout/labelAnchor';
import { Button } from './ui/button';
import { ROOM_W, ROOM_H, ROOM_OBJECT_SIZES, hasSpriteSize, spriteBounds, resolveHitBoxes, type HitInput } from '../layout/roomLayout';
import { Frame } from './ui/Frame';
import { fonts, fontSizes } from '../theme';
import { FRAME_KIT } from '../art/uiFrames';

const PLAQUE_FRAME = FRAME_KIT.find((f) => f.id === 'ui/frame-plaque')!;
const ACTION_GROUP_WIDTH = 200;
const ACTION_GROUP_HEIGHT = 40;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

// Label, panel and buttons use the objectOverlay theme variables (themeVariables in
// theme/cssVariables.ts); the label and button pairs are listed in themePairs and meet 4.5:1.
const objectOverlayThemeStyles = {
  label: {
    color: 'var(--theme-object-overlay-text-accent)',
    backgroundColor: 'var(--theme-object-overlay-surface)',
  },
  panel: { backgroundColor: 'var(--theme-object-overlay-surface)' },
  button: {
    backgroundColor: 'var(--theme-object-overlay-surface)',
    color: 'var(--theme-object-overlay-text)',
  },
} as const;

// The room's on-screen rectangle. With a game it comes from game.scale.displaySize and the canvas
// bounds; without one it comes from the layout the store holds. It is read again on every render,
// and a render is forced when the scale resizes or the window does.
function useRoomRect(game: Phaser.Game | null | undefined): Rect | null {
  const layout = useUiStore((s) => s.canvasLayout);
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    window.addEventListener('resize', bump);
    game?.scale.on?.('resize', bump);
    return () => {
      window.removeEventListener('resize', bump);
      game?.scale.off?.('resize', bump);
    };
  }, [game]);
  const canvas = game?.canvas;
  if (game && canvas) {
    const r = canvas.getBoundingClientRect();
    const { width, height } = game.scale.displaySize;
    return { x: r.left, y: r.top, width, height };
  }
  if (!layout) return null;
  const z = layout.zoom / layout.dpr;
  return { x: layout.left, y: layout.top, width: ROOM_W * z, height: ROOM_H * z };
}

// Name plaque above the object's top edge and its action buttons below the bottom edge, both anchored to the canvas.
export function ObjectOverlay({ game: gameProp }: { game?: Phaser.Game | null } = {}) {
  const storeGame = useUiStore((s) => s.game);
  const roomRect = useRoomRect(gameProp ?? storeGame);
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

  if (state === null || !roomRect) return null;

  const view = getSceneView(state, scene);

  // One tap target per visible object, placed by resolveHitBoxes: at least 44x44, 8 px apart, inside the room.
  const kx0 = roomRect.width / ROOM_W;
  const ky0 = roomRect.height / ROOM_H;
  const entries = view.flatMap((o) => {
    const sp = sceneSpec.objects.find((s) => s.id === o.id);
    if (!sp || !hasSpriteSize(sp.asset)) return [];
    const sb = spriteBounds(sp.position, { x: 0, y: 0 }, sp.scale, ROOM_OBJECT_SIZES[sp.asset]);
    return [{ id: o.id, name: o.name, sb }];
  });
  const hitInputs: HitInput[] = entries.map((e) => {
    const rect = { x: e.sb.x * kx0, y: e.sb.y * ky0, width: e.sb.width * kx0, height: e.sb.height * ky0 };
    return { id: e.id, rect, priority: rect.width * rect.height };
  });
  const hitBoxes = resolveHitBoxes(hitInputs, { width: roomRect.width, height: roomRect.height }, { nudge: roomRect.width < 768 });
  const hitLayer = (
    <div
      data-testid="object-hit-layer"
      style={{ position: 'fixed', left: 0, top: 0, width: 0, height: 0, pointerEvents: 'none', zIndex: 10 }}
    >
      {entries.map((e) => {
        const box = hitBoxes[e.id];
        return (
          <button
            key={e.id}
            type="button"
            tabIndex={-1}
            aria-label={e.name}
            data-testid={`object-hit-${e.id}`}
            style={{ position: 'absolute', left: roomRect.x + box.x, top: roomRect.y + box.y, width: box.width, height: box.height, pointerEvents: 'auto', background: 'transparent', border: 0, padding: 0, cursor: 'pointer', touchAction: 'manipulation' }}
            onClick={() => phaserToReact.emit('objectClick', { id: e.id, bounds: e.sb })}
          />
        );
      })}
    </div>
  );

  if (!activeId) return <>{hitLayer}</>;
  const object = view.find((o) => o.id === activeId);
  const spec = sceneSpec.objects.find((o) => o.id === activeId);
  if (!object || !spec) return <>{hitLayer}</>;
  if (!hasSpriteSize(spec.asset)) return <>{hitLayer}</>;

  // The object's sprite bounds scaled into the room rectangle.
  const canvasRect: Rect = roomRect;
  const kx = roomRect.width / ROOM_W;
  const ky = roomRect.height / ROOM_H;
  const b = spriteBounds(spec.position, { x: 0, y: 0 }, spec.scale, ROOM_OBJECT_SIZES[spec.asset]);
  const objectRect: Rect = { x: roomRect.x + b.x * kx, y: roomRect.y + b.y * ky, width: b.width * kx, height: b.height * ky };
  // The panes sit beside or below the game box, so nothing from them covers the room.
  const labelPosition = labelAnchor(objectRect, canvasRect, null, labelSize);
  const labelRect: Rect = { x: labelPosition.x, y: labelPosition.y, width: labelSize.width, height: labelSize.height };
  const groupRect = actionGroupRect(
    labelRect,
    { width: ACTION_GROUP_WIDTH, height: ACTION_GROUP_HEIGHT },
    null,
    canvasRect,
  );

  // The menu wrapper stays inside the room rectangle.
  const minLeft = canvasRect.x;
  const minTop = canvasRect.y;
  const maxLeft = Math.max(minLeft, canvasRect.x + canvasRect.width - ACTION_GROUP_WIDTH);
  const maxTop = Math.max(minTop, canvasRect.y + canvasRect.height - ACTION_GROUP_HEIGHT);
  const menuLeft = clamp(groupRect.x, minLeft, maxLeft);
  const menuTop = clamp(groupRect.y, minTop, maxTop);

  const announcement = `${object.name}. Actions: ${object.actions.map((action) => action.label).join(', ')}`;

  return (
    <>
      {hitLayer}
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
