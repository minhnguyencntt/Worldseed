import { isDoorTap, isInRect } from '../room/doorHitArea';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { winterRoom } from '../room/rooms/winterRoom';
import type { BlockedArea, Point } from '../room/types';
import { spacing, typeSizes, zIndex } from './tokens';

/** The outdoor screens that have a cottage door or a gate. */
export type OutdoorScreen = 'winter' | 'garden' | 'village';
export type ExitKind = 'door' | 'gate';

export const COTTAGE_DOOR_NAME = 'Cottage door';
/** The gate of the winter and home gardens: the way to the village. */
export const VILLAGE_GATE_NAME = 'Village gate';
/** The gate of the village: the way back to the winter garden. */
export const WINTER_GATE_NAME = 'Winter Gate';

/** The drawn gate's tap zone on the gardens (x 144-176, y 160-180 in the art). */
const GARDEN_GATE_AREA: BlockedArea = { x: 144, y: 160, width: 32, height: 20 };
/** The drawn gate's tap zone in the village (x 290-310, y 90-108 in the art). */
const VILLAGE_GATE_AREA: BlockedArea = { x: 290, y: 90, width: 20, height: 18 };

const GATE_AREAS: Record<OutdoorScreen, BlockedArea> = {
  winter: GARDEN_GATE_AREA,
  garden: GARDEN_GATE_AREA,
  village: VILLAGE_GATE_AREA,
};

/** The cottage door's position on a screen, or undefined when the screen has no door. */
function doorPosition(screen: OutdoorScreen): Point | undefined {
  if (screen === 'winter') return winterRoom.objects.find((o) => o.id === 'door')?.position;
  if (screen === 'garden') return gardenRoom.objects.find((o) => o.id === 'cottage-door')?.position;
  return undefined;
}

/** The exit under a room point, if any. The gate is checked first, as the scenes do. */
export function exitAt(screen: OutdoorScreen, point: Point): ExitKind | null {
  if (isInRect(point, GATE_AREAS[screen])) return 'gate';
  const door = doorPosition(screen);
  if (door && isDoorTap(point, door)) return 'door';
  return null;
}

/** The name of an exit on a screen, or null when the screen has no such exit. */
export function exitLabelFor(screen: OutdoorScreen, exit: ExitKind): string | null {
  if (exit === 'door') return doorPosition(screen) ? COTTAGE_DOOR_NAME : null;
  return screen === 'village' ? WINTER_GATE_NAME : VILLAGE_GATE_NAME;
}

/** The name to show for a tap or hover on a room point, or null when no exit is there. */
export function exitLabelAt(screen: OutdoorScreen, point: Point): string | null {
  const exit = exitAt(screen, point);
  return exit ? exitLabelFor(screen, exit) : null;
}

export interface ExitLabel {
  /** Shows the name as live text, or hides the label when null. */
  show(name: string | null): void;
  destroy(): void;
}

/**
 * The live text that names an exit, shown over the top of the game view. It takes no pointer
 * events, so it never blocks a tap on the scene.
 */
export function createExitLabel(parent: HTMLElement): ExitLabel {
  if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  const el = document.createElement('div');
  el.className = 'exit-label';
  el.setAttribute('data-exit-label', '');
  el.setAttribute('aria-live', 'polite');
  el.style.position = 'absolute';
  el.style.top = `${spacing.sm}px`;
  el.style.left = '50%';
  el.style.transform = 'translateX(-50%)';
  el.style.maxWidth = 'calc(100% - 16px)';
  el.style.padding = `${spacing.xs}px ${spacing.sm}px`;
  el.style.background = '#1B2B38';
  el.style.color = '#F4F1EA';
  el.style.fontSize = `${typeSizes.body}px`;
  el.style.whiteSpace = 'nowrap';
  el.style.pointerEvents = 'none';
  el.style.zIndex = String(zIndex.L50);
  el.hidden = true;
  parent.appendChild(el);
  return {
    show(name) {
      if (name) {
        el.textContent = name;
        el.hidden = false;
      } else {
        el.hidden = true;
      }
    },
    destroy() {
      el.remove();
    },
  };
}
