import type { BoyWalkScene } from './boyWalk';

// The live boy state a debug check reads: position, facing and the current animation key.
export interface BoyDebugState {
  x: number;
  y: number | undefined;
  facing: string;
  clip: string | undefined;
}

// Installs target.__boyDebug, a function that returns the boy's live state. The scene supplies the boy
// sprite through boySheetSprite, which resolves it with findBoySprite.
export function installBoyDebugHook(
  scene: BoyWalkScene & { boySheetSprite(): Phaser.GameObjects.Sprite | undefined },
  target: Window & { __boyDebug?: () => BoyDebugState },
): void {
  target.__boyDebug = (): BoyDebugState => {
    const sprite = scene.boySheetSprite();
    const facing = scene.boy.facing;
    const clip = sprite?.anims?.currentAnim?.key;
    return { x: scene.boy.x, y: sprite?.y, facing, clip };
  };
}
