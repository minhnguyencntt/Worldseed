import Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AnimationDef, AssetManifest } from '@game/assets/manifest';
import { resolveCharacterAnimation } from '@game/engine/characterAnimation';
import type { CharacterAnimationName } from '@game/engine/characterAnimation';
import { layerDepth } from '@game/engine/layers';
import type { InputLayer } from './input';
import { reactToPhaser, type Unsubscribe } from './events';

export type BoyAnimation = 'walk-left' | 'walk-right' | 'idle' | 'interact';

const BOY_ANIMATIONS: readonly BoyAnimation[] = ['walk-left', 'walk-right', 'idle', 'interact'];

// The boy sheet texture. Animation keys are the manifest names (walk-left, not a prefixed form).
const BOY_SHEET_TEXTURE = 'character:boy-sheet';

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
function boyClipFrames(clip: unknown): readonly number[] | undefined {
  if (Array.isArray(clip)) return clip.every((frame) => typeof frame === 'number') ? (clip as number[]) : undefined;
  if (clip && typeof clip === 'object' && Array.isArray((clip as AnimationDef).frames)) return (clip as AnimationDef).frames;
  return undefined;
}

function boyClipFrameRate(clip: unknown, name: BoyAnimation): number {
  if (clip && typeof clip === 'object' && !Array.isArray(clip)) {
    const rate = (clip as AnimationDef).frameRate;
    if (typeof rate === 'number' && rate > 0) return rate;
  }
  if (name === 'idle') return 4;
  if (name === 'interact') return 8;
  return 10;
}

export interface Characters {
  sprites: Phaser.GameObjects.Sprite[];
  play(target: string, name: BoyAnimation, onComplete?: () => void): void;
  dispose(): void;
}

// Creates the character sprites for a scene, idles them, and wires click and animation events.
export function createCharacters(
  scene: Phaser.Scene,
  specs: CharacterSpec[],
  manifest: AssetManifest,
  resolveKey: (id: string) => string,
  input: InputLayer,
): Characters {
  const sprites: Phaser.GameObjects.Sprite[] = [];
  const map = new Map<string, { sprite: Phaser.GameObjects.Sprite; spec: CharacterSpec }>();
  const createdAnims: string[] = [];
  // Manifest-name clips already created on character:boy-sheet. ensureAnim reuses these
  // instead of registering a second prefixed animation for the same clip.
  const boyManifestKeys = new Set<string>();

  // The live boy texture is character:boy-sheet (character:boy when that asset carries the sheet clips).
  // Idle-only fixtures stay on ensureAnim below; a sheet entry missing one of the four ids is not the boy sheet.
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
  // Register them under their manifest names before any boy sprite plays.
  // Idle, walk-left and walk-right loop (repeat -1); interact plays once (repeat 0).
  const bootSheetClips: ManifestClip[] = [];
  let registered = 0;
  if (boyEntry?.animations) {
    const animations = boyEntry.animations;
    const animExists = typeof scene.anims.exists === 'function' ? (name: string) => scene.anims.exists(name) : () => false;
    for (const name of BOY_ANIMATIONS) {
      const clip = animations[name];
      const frames = boyClipFrames(clip);
      if (!frames || frames.length === 0) continue;
      registered += 1;
      if (!animExists(name)) {
        bootSheetClips.push({
          id: name,
          frames,
          frameRate: boyClipFrameRate(clip, name),
        });
      }
    }
  }
  registerCharacterAnimations(scene.anims, bootSheetClips);
  for (const clip of bootSheetClips) {
    createdAnims.push(clip.id);
    boyManifestKeys.add(clip.id);
  }
  const sheetLoaded = typeof scene.textures?.exists === 'function' && scene.textures.exists(BOY_SHEET_TEXTURE);
  const boySheetReady = sheetLoaded && registered === BOY_ANIMATIONS.length;

  // Registers the manifest animation as a Phaser animation once, keyed `${asset}:${animation}`.
  const ensureAnim = (assetId: string, animation: string): string | null => {
    if (assetId === BOY_SHEET_TEXTURE && boyManifestKeys.has(animation)) return sheetLoaded ? animation : null;
    const key = `${assetId}:${animation}`;
    const asset = manifest.assets.find((a) => a.id === assetId);
    const def: AnimationDef | undefined = asset?.animations?.[animation];
    if (!asset || !def || !scene.textures.exists(assetId)) return null;
    if (!scene.anims.exists(key)) {
      scene.anims.create({
        key,
        frames: scene.anims.generateFrameNumbers(assetId, { frames: def.frames }),
        frameRate: def.frameRate,
        repeat: def.repeat,
      });
      createdAnims.push(key);
    }
    return key;
  };

  // Places a character sprite, idles it, and plays interact then idle when it is clicked.
  const createCharacter = (spec: CharacterSpec): Phaser.GameObjects.Sprite => {
    const idle = resolveCharacterAnimation(spec, 'idle', manifest);
    const interact = resolveCharacterAnimation(spec, 'interact', manifest);
    const origin = manifest.assets.find((a) => a.id === idle.asset)?.origin ?? { x: 0, y: 0 };
    const idleKey = ensureAnim(idle.asset, idle.animation);
    const interactKey = ensureAnim(interact.asset, interact.animation);

    const sprite = scene.add
      .sprite(spec.position.x, spec.position.y, idleKey ? idle.asset : resolveKey(idle.asset))
      .setOrigin(origin.x, origin.y)
      .setScale(spec.scale)
      .setDepth(layerDepth(spec.layer));
    if (idleKey) sprite.play(idleKey);
    // Idle starts once the sheet clips are registered, under the manifest name.
    if (spec.id === 'boy' && boySheetReady) sprite.play('idle');

    sprite.setInteractive({ useHandCursor: true });
    input.bindCharacter(sprite, spec.id, () => {
      if (!idleKey) return;
      if (!interactKey || interactKey === idleKey) return;
      sprite.play(interactKey);
      sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => sprite.play(idleKey));
    });
    map.set(spec.id, { sprite, spec });
    return sprite;
  };

  // Plays a named animation on the character with the given id; unknown targets or names are ignored.
  const playCharacterAnimation = (target: string, name: BoyAnimation, onComplete?: () => void): void => {
    const entry = map.get(target);
    if (!entry || !BOY_ANIMATIONS.includes(name)) return;
    // The boy sheet clips are keyed by the manifest name. Pass that name through with no reformatting.
    // A one-shot returns to the looping idle when it completes.
    if (entry.spec.id === 'boy' && boySheetReady) {
      const boy = entry.sprite;
      boy.play(name);
      if (onComplete) boy.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => onComplete());
      if (name !== 'idle') {
        boy.once(Phaser.Animations.Events.ANIMATION_COMPLETE, (anim: Phaser.Animations.Animation) => {
          if (anim.key === name) boy.play('idle');
        });
      }
      return;
    }
    // Walk clips share the walk asset; the requested name is the manifest animation name.
    const ref =
      name === 'walk-left' || name === 'walk-right'
        ? { asset: resolveCharacterAnimation(entry.spec, 'walk', manifest).asset, animation: name }
        : resolveCharacterAnimation(entry.spec, name as CharacterAnimationName, manifest);
    const key = ensureAnim(ref.asset, ref.animation);
    if (!key) return;
    entry.sprite.play(key);
    if (onComplete) entry.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => onComplete());
    if (name !== 'idle') {
      const idle = resolveCharacterAnimation(entry.spec, 'idle', manifest);
      const idleKey = ensureAnim(idle.asset, idle.animation);
      if (idleKey && idleKey !== key) entry.sprite.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => entry.sprite.play(idleKey));
    }
  };

  for (const spec of specs) sprites.push(createCharacter(spec));

  const unsubscribe: Unsubscribe = reactToPhaser.on('playAnimation', ({ target, name }) => playCharacterAnimation(target, name as BoyAnimation));

  return {
    sprites,
    play: playCharacterAnimation,
    dispose(): void {
      unsubscribe();
      for (let i = 0; i < sprites.length; i++) {
        sprites[i].removeAllListeners();
        sprites[i].destroy();
      }
      sprites.length = 0;
      map.clear();
      for (let i = 0; i < createdAnims.length; i++) scene.anims.remove(createdAnims[i]);
      createdAnims.length = 0;
    },
  };
}
