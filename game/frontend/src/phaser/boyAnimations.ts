import type Phaser from 'phaser';
import type { AnimationDef, AssetManifest } from '@game/assets/manifest';
import { BOY_ANIMATION_CLIPS } from './boyAnimationClips';

// The boy sheet texture. Animation keys are the manifest names (walk-left, not a prefixed form).
export const BOY_SHEET_TEXTURE = 'character:boy-sheet';

export type BoyClipName = keyof typeof BOY_ANIMATION_CLIPS;

export const BOY_CLIP_NAMES = Object.keys(BOY_ANIMATION_CLIPS) as BoyClipName[];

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
  for (const name of BOY_CLIP_NAMES) {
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

// Boy sheet clips created for one scene, plus the listener that creates them.
export interface BoySheetBinding {
  boyManifestKeys: ReadonlySet<string>;
  boySheetReady: boolean;
  sheetLoaded: boolean;
  unbind(): void;
}

// Resolves the four boy clips from the manifest and creates them once character:boy-sheet exists.
// When the texture is already loaded, creation runs immediately. Otherwise it runs in the addtexture handler.
export function bindBoySheetAnimations(
  scene: Phaser.Scene,
  manifest: AssetManifest,
  createdAnims: string[],
): BoySheetBinding {
  const boyManifestKeys = new Set<string>();
  // The live boy texture is character:boy-sheet (character:boy when that asset carries the sheet clips).
  // Idle-only fixtures stay on ensureAnim; a sheet entry missing one of the four ids is not the boy sheet.
  const boyEntry = manifest.assets.find((asset) => {
    if (asset.id !== BOY_SHEET_TEXTURE && asset.id !== 'character:boy') return false;
    const animations = asset.animations;
    if (!animations) return false;
    const hasWalkRight = 'walk-right' in animations;
    const hasWalkLeft = 'walk-left' in animations;
    const hasInteract = 'interact' in animations;
    if (asset.id === 'character:boy' && !hasWalkRight && !(hasWalkLeft && hasInteract)) return false;
    return hasWalkLeft || hasWalkRight || hasInteract;
  });
  // Clips are the character:boy-sheet animations when that asset is the sheet the scene
  // already resolved (character:boy only when that entry carries the same clips).
  // Frame lists come from the manifest. Creation waits until the sheet texture is added.
  // Idle, walk-left and walk-right loop (repeat -1); interact plays once (repeat 0).
  const bootSheetClips: ManifestClip[] = [];
  let registered = 0;
  if (boyEntry?.animations) {
    const animations = boyEntry.animations;
    for (const name of BOY_CLIP_NAMES) {
      const clip = animations[name];
      const frames = boyClipFrames(clip);
      if (!frames || frames.length === 0) continue;
      registered += 1;
      bootSheetClips.push({
        id: name,
        frames,
        frameRate: boyClipFrameRate(clip, name),
      });
    }
  }

  const textures = scene.textures;
  const anims = scene.anims;
  // Keys already created or already present, so a second call does not register them again.
  const createdBoyKeys = new Set<string>();

  // Creates walk-left, walk-right, idle and interact on character:boy-sheet from the
  // manifest frame lists above. Skips a key when the animation manager already has it.
  function createBoyAnimations(manager: Phaser.Animations.AnimationManager): void {
    const pending: ManifestClip[] = [];
    const animExists = typeof manager.exists === 'function' ? (name: string) => manager.exists(name) : () => false;
    for (const clip of bootSheetClips) {
      if (createdBoyKeys.has(clip.id) || animExists(clip.id)) {
        createdBoyKeys.add(clip.id);
        continue;
      }
      createdBoyKeys.add(clip.id);
      pending.push(clip);
    }
    if (pending.length === 0) return;
    registerCharacterAnimations(manager, pending);
    for (const clip of pending) {
      createdAnims.push(clip.id);
      boyManifestKeys.add(clip.id);
    }
  }

  // When the sheet is already loaded, create the four clips once. Otherwise do nothing;
  // the addtexture handler below creates them when the texture arrives.
  function boyAnimationsReady(textureManager: Phaser.Textures.TextureManager, manager: Phaser.Animations.AnimationManager): void {
    if (typeof textureManager?.exists !== 'function' || !textureManager.exists(BOY_SHEET_TEXTURE)) return;
    createBoyAnimations(manager);
  }

  const onBoySheetAdded = (key: string): void => {
    if (key === BOY_SHEET_TEXTURE) createBoyAnimations(anims);
  };
  // Scene doubles used by existing callers may omit EventEmitter methods; the real manager has them.
  if (typeof textures?.on === 'function') textures.on('addtexture', onBoySheetAdded);
  boyAnimationsReady(textures, anims);

  const sheetLoaded = typeof textures?.exists === 'function' && textures.exists(BOY_SHEET_TEXTURE);
  const boySheetReady = sheetLoaded && registered === BOY_CLIP_NAMES.length;

  return {
    boyManifestKeys,
    boySheetReady,
    sheetLoaded,
    unbind(): void {
      if (typeof textures?.off === 'function') textures.off('addtexture', onBoySheetAdded);
    },
  };
}
