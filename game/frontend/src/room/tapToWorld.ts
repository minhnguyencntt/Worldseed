import type Phaser from 'phaser';
import type { Room } from './types';

/** The only pointer fields we read: Phaser already folds camera scroll, zoom and canvas scaling into them. */
export type TapPointer = Pick<Phaser.Input.Pointer, 'worldX' | 'worldY'>;

/** Map a mouse or touch pointer to a room point, or null when it is not a usable point inside the room. */
export function tapToWorld(pointer: TapPointer, room: Pick<Room, 'width' | 'height'>): { x: number; y: number } | null {
  const { worldX: x, worldY: y } = pointer;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || y < 0 || x > room.width || y > room.height) return null;
  return { x, y };
}
