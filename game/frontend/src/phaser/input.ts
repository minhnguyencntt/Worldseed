import { moveFocus } from '@game/engine/buildScene';
import { walkTargetX } from '@game/engine/walkTarget';
import type { SceneObject } from '@game/entities/SceneObject';
import type { SoundId } from '../art/audio/soundSet';
import { useGameStore } from '../store/gameStore';
import { useUiStore } from '../store/uiStore';
import { isOverlayEcho } from '../runtime/overlayEcho';
import { play } from '../runtime/sfx';
import { phaserToReact, type ObjectBounds } from './events';
import { handleMenuKey } from './menuKeys';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { screenToGame, type ScreenRect } from './pointerMapping';
import { clampFloorX, clampFloorY } from './boyWalk';
import { FLOOR_TOP_Y } from '../layout/roomLayout';
import { collectUiRects, isOverUi, isTap } from './pointerGuard';

export interface InputKeyboard {
  on(event: 'keydown', fn: (e: KeyboardEvent) => void): unknown;
  off(event: 'keydown', fn: (e: KeyboardEvent) => void): unknown;
}

// Scene pointer event: the pointer's world x and the interactive objects under it (empty on the floor).
// The DOM event carries the client position and the element it hit (the canvas).
export interface ScenePointer {
  worldX: number;
  event?: { clientX?: number; clientY: number; target?: unknown; changedTouches?: ArrayLike<{ clientX: number; clientY: number }> };
}

export type ScenePointerDown = (pointer: ScenePointer, currentlyOver: unknown[]) => void;
export type ScenePointerUp = ScenePointerDown;

export interface InputPlugin {
  keyboard?: InputKeyboard | null;
  // Optional: the scene input plugin, used for floor taps (pointer-down, then pointer-up).
  on?(event: 'pointerdown', fn: ScenePointerDown): unknown;
  on?(event: 'pointerup', fn: ScenePointerUp): unknown;
  on?(event: 'pointerupoutside', fn: ScenePointerUp): unknown;
  off?(event: 'pointerdown', fn: ScenePointerDown): unknown;
  off?(event: 'pointerup', fn: ScenePointerUp): unknown;
  off?(event: 'pointerupoutside', fn: ScenePointerUp): unknown;
}

export interface PointerTarget {
  on(e: 'pointerdown', fn: () => void): unknown;
  off(e: 'pointerdown', fn: () => void): unknown;
}

// The walk the boy takes when an object is clicked: set the target x, then start walking.
export interface WalkDriver {
  // Optional: told the clicked object id and its canvas bounds before the target is set, so arrival can report both.
  select?(id: string, bounds: ObjectBounds): void;
  setTarget(x: number): void;
  // Optional: walks the boy to a floor x and feet y (a floor click has no object to arrive at).
  walkToX?(x: number, y?: number): void;
  // Optional: clears any pending object walk before a floor walk starts (bound to the scene).
  clearPendingWalk?(): void;
  // Starts the walk to the clicked object; onArrive runs once when the boy arrives.
  start(target: SceneObject, onArrive: () => void): void;
  // Runs the arrival for a clicked object: its action, then interact.
  arrive?(target: SceneObject): void;
}

export interface InputLayer {
  moveFocus(delta: 1 | -1): string | null;
  focusObject(id: string | null): void;
  focusedId(): string | null;
  bindCharacter(target: PointerTarget, id: string, onDown?: () => void): void;
  destroy(): void;
}

// Object rectangle in canvas coordinates: the world-space bounds minus the main camera scroll,
// scaled by the main camera zoom (1 when the camera reports none).
export function boundsOf(
  obj: { getBounds(): { x: number; y: number; width: number; height: number } },
  camera: { scrollX: number; scrollY: number; zoom?: number },
): ObjectBounds {
  const b = obj.getBounds();
  const zoom = camera.zoom ?? 1;
  return {
    x: (b.x - camera.scrollX) * zoom,
    y: (b.y - camera.scrollY) * zoom,
    width: b.width * zoom,
    height: b.height * zoom,
  };
}

export function createInputLayer(
  input: InputPlugin,
  objects: SceneObject[],
  // Main camera at scroll 0,0 and zoom 1 when the caller does not pass one.
  camera: { scrollX: number; scrollY: number; zoom?: number } = { scrollX: 0, scrollY: 0, zoom: 1 },
  walk?: WalkDriver,
  // The game canvas (scene.game.canvas): floor taps map client x through its bounding rect, not the event target.
  gameCanvas: { getBoundingClientRect(): ScreenRect } | null = null,
): InputLayer {
  const focusedId = (): string | null => {
    for (let i = 0; i < objects.length; i++) {
      if (objects[i].isFocused) return objects[i].spec.id;
    }
    return null;
  };

  // Payload reused across focus emits so focus allocates nothing per call.
  // Hover emits a fresh payload per call: listeners may keep the object they were given.
  const focusPayload = { id: null as string | null };

  // Publishes the current focus to the React store and the event bridge, then returns it.
  const report = (): string | null => {
    const id = focusedId();
    useGameStore.getState().setFocusedObject(id);
    focusPayload.id = id;
    phaserToReact.emit('focusChange', focusPayload);
    return id;
  };

  // Moves focus one step, then publishes the result.
  const step = (delta: 1 | -1): string | null => {
    moveFocus(objects, delta);
    return report();
  };

  // One gated entry point for every input-layer sound: nothing plays while muted.
  const playSfx = (id: SoundId): void => {
    if (!useUiStore.getState().soundEnabled) return;
    try { play(id); } catch { /* audio must never break input */ }
  };

  // The object currently under the pointer, so a hover sound plays once per newly hovered object.
  let hoveredId: string | null = null;

  let active = true;
  const releasers: Array<() => void> = [];
  // Game point under the pointer: the client position mapped through the canvas rect and the logical size.
  // Never reads the event target or the pointer's world x.
  // Returns null when no DOM event, no canvas or no finite client position is attached, so no walk starts.
  const floorPoint = (pointer: ScenePointer): { x: number; y: number } | null => {
    const dom = pointer.event;
    if (!dom) return null;
    const rect = gameCanvas?.getBoundingClientRect();
    if (!rect) return null;
    const cx = dom.clientX ?? dom.changedTouches?.[0]?.clientX ?? NaN;
    const cy = dom.clientY ?? dom.changedTouches?.[0]?.clientY ?? NaN;
    const game = screenToGame(cx, cy, rect, GAME_WIDTH, GAME_HEIGHT);
    if (game === null) return null;
    // A tap above the floor band (a wall) is no floor point: it starts no walk.
    if (game.y < FLOOR_TOP_Y) return null;
    return { x: clampFloorX(game.x), y: clampFloorY(game.y) };
  };
  // Client position of a scene pointer; falls back to the world x when no DOM event is attached.
  const clientPoint = (pointer: ScenePointer): { x: number; y: number } => ({
    x: pointer.event?.clientX ?? pointer.worldX,
    y: pointer.event?.clientY ?? 0,
  });
  // The pending press: where it began, and whether it began over UI or over an object (no floor walk).
  let floorDown: { x: number; y: number; blocked: boolean } | null = null;
  const onFloorDown: ScenePointerDown = (pointer, currentlyOver) => {
    // Clear any leftover press before recording this one so a stale floorDown never blocks the next tap.
    floorDown = null;
    if (!active) return;
    const point = clientPoint(pointer);
    // Collect UI rects at each press: do not cache across presses (layout may have changed).
    const overUi = isOverUi(point.x, point.y, collectUiRects(document));
    floorDown = { ...point, blocked: overUi || currentlyOver.length > 0 };
  };
  // A tap that began on the floor walks the boy once; drags and presses that began over UI or an object do not.
  // The Phaser echo of an overlay tap (within OVERLAY_ECHO_MS of markOverlayAction) starts no floor walk.
  const onFloorUp: ScenePointerUp = (pointer) => {
    const down = floorDown;
    // Always clear the press record on pointerup, whether the tap is accepted or rejected.
    floorDown = null;
    if (isOverlayEcho()) return;
    if (!active || !walk?.walkToX || !down || down.blocked) return;
    const up = clientPoint(pointer);
    if (!isTap(down, up)) return;
    // Re-collect the UI rects at release: the layout may have changed since the press.
    if (isOverUi(up.x, up.y, collectUiRects(document))) return;
    // A wall tap (above the floor band) gives no point: it starts no walk and plays no click.
    const point = floorPoint(pointer);
    if (point === null) return;
    // Clear any pending object walk before the floor walk starts (also when walkToX early-returns).
    walk.clearPendingWalk?.();
    walk.walkToX(point.x, point.y);
    try { playSfx('click'); } catch { /* audio must never break a walk */ }
  };
  // A release outside the canvas ends the press too: it clears floorDown so a stale press cannot block the next tap.
  const onFloorUpOutside: ScenePointerUp = () => {
    floorDown = null;
  };
  input.on?.('pointerdown', onFloorDown);
  input.on?.('pointerup', onFloorUp);
  input.on?.('pointerupoutside', onFloorUpOutside);
  for (const o of objects) {
    o.onInteract(() => {
      if (!active) return;
      if (isOverlayEcho()) return;
      playSfx('click');
      // Walk to the object's x and start walking; objectClick is emitted on arrival (SG-3.3).
      walk?.select?.(o.spec.id, boundsOf(o, camera));
      walk?.setTarget(walkTargetX(o.spec));
      walk?.start(o, () => walk?.arrive?.(o));
    });
    o.onHoverChange((e) => {
      if (!active) return;
      if (e.over) {
        if (hoveredId !== e.objectId) { hoveredId = e.objectId; playSfx('hover'); }
        phaserToReact.emit('objectHover', { id: e.objectId, bounds: boundsOf(o, camera) });
      } else {
        if (hoveredId === e.objectId) hoveredId = null;
        phaserToReact.emit('objectHover', { id: null, bounds: null });
      }
    });
  }

  // Keyboard navigation: Tab and arrows move focus, Enter and Space activate the focused
  // object, Escape asks the React side to close its menu.
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!active) return;
    switch (e.key) {
      case 'Tab':
        e.preventDefault();
        step(e.shiftKey ? -1 : 1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        e.preventDefault();
        step(-1);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        e.preventDefault();
        step(1);
        break;
      case 'Enter':
      case ' ':
        for (const o of objects) o.handleKey(e.key);
        break;
      case 'Escape':
        handleMenuKey(e.key);
        break;
    }
  };

  const keyboard = input.keyboard ?? null;
  keyboard?.on('keydown', onKeyDown);

  return {
    moveFocus(delta: 1 | -1): string | null {
      return step(delta);
    },
    focusObject(id: string | null): void {
      objects.forEach((o) => {
        if (id !== null && o.spec.id === id) o.focus();
        else o.blur();
      });
      report();
    },
    focusedId,
    bindCharacter(target: PointerTarget, id: string, onDown?: () => void): void {
      const fn = (): void => {
        if (!active) return;
        phaserToReact.emit('characterClick', { id });
        onDown?.();
      };
      target.on('pointerdown', fn);
      releasers.push(() => target.off('pointerdown', fn));
    },
    destroy(): void {
      if (!active) return;
      active = false;
      keyboard?.off('keydown', onKeyDown);
      input.off?.('pointerdown', onFloorDown);
      input.off?.('pointerup', onFloorUp);
      input.off?.('pointerupoutside', onFloorUpOutside);
      releasers.splice(0).forEach((release) => release());
    },
  };
}
