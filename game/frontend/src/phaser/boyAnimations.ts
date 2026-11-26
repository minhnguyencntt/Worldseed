import type Phaser from 'phaser';

// A clip is either a bare frame list or an object whose frames field holds that list.
export type BoyClip = readonly number[] | { frames?: readonly number[] | undefined };

const BOY_CLIPS = ['walk-left', 'walk-right', 'idle', 'interact'] as const;

type BoyClipName = (typeof BOY_CLIPS)[number];

function isBareFrameList(clip: BoyClip): clip is readonly number[] {
  return Array.isArray(clip);
}

// Reads frame indices from a bare list or from clip.frames. Missing clips return undefined.
function framesOf(clip: BoyClip | undefined): readonly number[] | undefined {
  if (clip == null) return undefined;
  if (isBareFrameList(clip)) return clip;
  if (!Array.isArray(clip.frames)) return undefined;
  return clip.frames;
}

// Registers walk-left, walk-right, idle and interact on the sheet key. Walk and interact
// run at 8 fps; idle at 4. Walk and idle loop; interact plays once. A missing clip throws.
export function registerBoyAnimations(
  anims: Phaser.Animations.AnimationManager,
  sheetKey: string,
  animations: Readonly<Record<string, BoyClip | undefined>> | undefined,
): void {
  const resolved: { name: BoyClipName; frames: readonly number[] }[] = [];
  for (const name of BOY_CLIPS) {
    const frames = framesOf(animations?.[name]);
    if (!frames) throw new Error(`boy animation ${name} missing`);
    resolved.push({ name, frames });
  }
  for (const { name, frames } of resolved) {
    const frameRate = name === 'idle' ? 4 : 8;
    const repeat = name === 'interact' ? 0 : -1;
    anims.create({
      key: `${sheetKey}-${name}`,
      frames: frames.map((i) => ({ key: sheetKey, frame: i })),
      frameRate,
      repeat,
    });
  }
}
