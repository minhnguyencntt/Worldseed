import type Phaser from 'phaser';
import type { AnimationDef } from '@game/assets/manifest';

// The boy sheet texture. Animation keys are the manifest names (walk-left, not a prefixed form).
export const BOY_SHEET_TEXTURE = 'character:boy-sheet';

// One named clip from a parsed manifest animation entry.
export interface ManifestClip {
  id: string;
  frames: readonly number[];
  frameRate: number;
}

// Registers one Phaser animation per manifest clip on character:boy-sheet.
// Idle and walk loop; interact plays once. Keys are the manifest clip ids.
export function registerCharacterAnimations(anims: Phaser.Animations.AnimationManager, clips: ManifestClip[]): void {
  for (const clip of clips) {
    // texture is kept for callers that assert the sheet key. Phaser's AnimationConfig
    // types omit it; frames already carry key 'character:boy-sheet'.
    const config = {
      key: clip.id,
      frames: clip.frames.map((frame) => ({ key: 'character:boy-sheet', frame })),
      frameRate: clip.frameRate,
      repeat: clip.id === 'interact' ? 0 : -1,
      texture: BOY_SHEET_TEXTURE,
      defaultTextureKey: BOY_SHEET_TEXTURE,
    };
    anims.create(config);
  }
}

// A clip is a parsed animation def or a bare frame list from a fixture that skipped the parser.
export function boyClipFrames(clip: unknown): readonly number[] | undefined {
  if (Array.isArray(clip)) return clip.every((frame) => typeof frame === 'number') ? (clip as number[]) : undefined;
  if (clip && typeof clip === 'object' && Array.isArray((clip as AnimationDef).frames)) return (clip as AnimationDef).frames;
  return undefined;
}

export function boyClipFrameRate(clip: unknown, name: string): number {
  if (clip && typeof clip === 'object' && !Array.isArray(clip)) {
    const rate = (clip as AnimationDef).frameRate;
    if (typeof rate === 'number' && rate > 0) return rate;
  }
  if (name === 'idle') return 4;
  if (name === 'interact') return 8;
  return 10;
}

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
