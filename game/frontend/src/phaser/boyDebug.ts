import type { BoyWalkScene } from './boyWalk';

// The live boy state a debug check reads: position, facing and the current animation key.
export interface BoyDebugState {
  x: number;
  y: number | undefined;
  facing: string;
  clip: string | undefined;
  // The x passed to the last floor walk (walkToX), undefined before the first floor click.
  lastWalkToX: number | undefined;
}

// Installs target.__boyDebug, a function that returns the boy's live state. The scene supplies the boy
// sprite through boySheetSprite, which resolves it with findBoySprite, and the last floor walk x through lastWalkToX.
export function installBoyDebugHook(
  scene: BoyWalkScene & { boySheetSprite(): Phaser.GameObjects.Sprite | undefined; lastWalkToX: number | undefined },
  target: Window & { __boyDebug?: () => BoyDebugState },
): void {
  target.__boyDebug = (): BoyDebugState => {
    const sprite = scene.boySheetSprite();
    const facing = scene.boy.facing;
    const clip = sprite?.anims?.currentAnim?.key;
    return { x: scene.boy.x, y: sprite?.y, facing, clip, lastWalkToX: scene.lastWalkToX };
  };
}
