import type Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';

// True while the boy's interact clip plays: an idle play request is held until the interact completes.
let interactHeld = false;

// Sets or clears the interact hold. Only the interact start and its completion callback call this.
export function setInteractHold(held: boolean): void {
  interactHeld = held;
}

// Whether the interact hold is set, so the play path can skip an idle request.
export function isInteractHeld(): boolean {
  return interactHeld;
}

// Runs build() with the scene's sprite factory wrapped: the sprite built under key keeps its play held
// during build(), so the caller's own idle play is the only one. Returns build()'s result and that sprite
// (null when none was built). The factory is restored afterwards, even if build() throws.
export function withBoySpritePlayHeld<T>(
  scene: Phaser.Scene,
  key: string,
  build: () => T,
): { built: T; boySprite: Phaser.GameObjects.Sprite | null } {
  const factory = scene.add;
  const original = factory?.sprite;
  if (!factory || typeof original !== 'function') return { built: build(), boySprite: null };
  const bound = original.bind(factory);
  const restore: Array<{ sprite: Phaser.GameObjects.Sprite; play: Phaser.GameObjects.Sprite['play'] }> = [];
  let boySprite: Phaser.GameObjects.Sprite | null = null;
  factory.sprite = (x: number, y: number, textureKey: string | Phaser.Textures.Texture, frame?: string | number) => {
    const sprite = bound(x, y, textureKey, frame);
    const name = typeof textureKey === 'string' ? textureKey : textureKey.key;
    if (name !== key || typeof sprite?.play !== 'function') return sprite;
    const play = sprite.play.bind(sprite);
    sprite.play = (() => sprite) as Phaser.GameObjects.Sprite['play'];
    restore.push({ sprite, play });
    boySprite = sprite;
    return sprite;
  };
  try {
    return { built: build(), boySprite };
  } finally {
    factory.sprite = original;
    for (let i = 0; i < restore.length; i++) restore[i].sprite.play = restore[i].play;
  }
}

// Finds the boy's sprite: the one the factory built, else one on the boy sheet texture, else the sprite
// at the index of the boy-sheet spec.
export function findBoySprite(
  sprites: Phaser.GameObjects.Sprite[],
  specs: CharacterSpec[],
  built: Phaser.GameObjects.Sprite | null,
  key: string,
): Phaser.GameObjects.Sprite | undefined {
  if (built && sprites.includes(built)) return built;
  for (let i = 0; i < sprites.length; i++) {
    const boySprite = sprites[i];
    if (boySprite?.texture?.key === key) return boySprite;
  }
  for (let i = 0; i < specs.length && i < sprites.length; i++) {
    if (specs[i]?.animations?.idle?.asset !== key) continue;
    const boySprite = sprites[i];
    const textureKey = boySprite?.texture?.key;
    if (textureKey != null && textureKey !== key) continue;
    return boySprite;
  }
  return undefined;
}
