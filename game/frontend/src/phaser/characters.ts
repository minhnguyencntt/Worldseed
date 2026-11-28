import Phaser from 'phaser';
import type { CharacterSpec } from '@game/content/schema';
import type { AnimationDef, AssetManifest } from '@game/assets/manifest';
import type { SceneObject } from '@game/entities/SceneObject';
import { resolveCharacterAnimation } from '@game/engine/characterAnimation';
import type { CharacterAnimationName } from '@game/engine/characterAnimation';
import { layerDepth } from '@game/engine/layers';
import type { InputLayer } from './input';
import { reactToPhaser, type Unsubscribe } from './events';
import { BOY_CLIP_NAMES, BOY_SHEET_TEXTURE, bindBoySheetAnimations, type BoyClipName } from './boyAnimations';
import { isInteractHeld, setInteractHold } from './boySprites';
import { startBoyWalk, WALK_SPEED_PX_PER_S, type BoyWalkScene } from './boyWalk';

export type BoyAnimation = BoyClipName;

const BOY_ANIMATIONS: readonly BoyAnimation[] = BOY_CLIP_NAMES;

export interface Characters {
  sprites: Phaser.GameObjects.Sprite[];
  play(target: string, name: BoyAnimation, onComplete?: () => void): void;
  // A SceneObject starts the object walk through startBoyWalk; a number is the boy's walk to that x, timed for arrival.
  walkTo(target: SceneObject | number, onArrive: () => void): void;
  interactThenIdle(): void;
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
  const boySheet = bindBoySheetAnimations(scene, manifest, createdAnims);

  // Registers the manifest animation as a Phaser animation once, keyed `${asset}:${animation}`.
  const ensureAnim = (assetId: string, animation: string): string | null => {
    if (assetId === BOY_SHEET_TEXTURE && boySheet.boyManifestKeys.has(animation)) return boySheet.sheetLoaded ? animation : null;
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
    if (spec.id === 'boy' && boySheet.boySheetReady) sprite.play('idle');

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
    // While interact plays, an idle request is held; the interact completion callback plays idle.
    if (name === 'idle' && isInteractHeld()) return;
    // The boy sheet clips are keyed by the manifest name. Pass that name through with no reformatting.
    // A one-shot returns to the looping idle when it completes.
    if (entry.spec.id === 'boy' && boySheet.boySheetReady) {
      const boy = entry.sprite;
      boy.play(name, true);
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

  // Walk entry for the character layer. An object delegates to startBoyWalk, which owns boy.x and runs arrival.
  // A numeric target plays the walk clip toward x and times arrival with a tween on a throwaway target:
  // boy.x is still written only by advanceBoyWalk, and this never touches the boy's position.
  const walkTo = (target: SceneObject | number, onArrive: () => void): void => {
    if (typeof target !== 'number') {
      // The scene passed to createCharacters is the BootScene, which carries the boy walk state startBoyWalk reads.
      startBoyWalk(scene as unknown as BoyWalkScene, target, onArrive);
      return;
    }
    const fromX = (scene as unknown as Partial<BoyWalkScene>).boy?.x ?? target;
    playCharacterAnimation('boy', target < fromX ? 'walk-left' : 'walk-right');
    // Scenes without a tween manager (doubles) keep the walk to update alone, as the other doubles do.
    if (typeof scene.tweens?.add !== 'function') return;
    const duration = (Math.abs(target - fromX) / WALK_SPEED_PX_PER_S) * 1000;
    const timer = { t: 0 };
    scene.tweens.add({ targets: timer, props: { t: { value: 1 } }, duration, onComplete: onArrive });
  };

  // Key play() just started for interact: the boy sheet uses the manifest name, otherwise the ensureAnim key.
  const interactAnimationKey = (): string => {
    const entry = map.get('boy');
    if (!entry) return 'interact';
    if (entry.spec.id === 'boy' && boySheet.boySheetReady) return 'interact';
    const ref = resolveCharacterAnimation(entry.spec, 'interact', manifest);
    return ensureAnim(ref.asset, ref.animation) ?? 'interact';
  };

  for (const spec of specs) sprites.push(createCharacter(spec));

  const unsubscribe: Unsubscribe = reactToPhaser.on('playAnimation', ({ target, name }) => playCharacterAnimation(target, name as BoyAnimation));

  const characters: Characters = {
    sprites,
    play: playCharacterAnimation,
    walkTo,
    // Interact starts immediately. Idle is requested only from that clip's complete event.
    interactThenIdle(): void {
      setInteractHold(true);
      this.play('boy', 'interact');
      const boy = map.get('boy')?.sprite;
      if (!boy || typeof boy.once !== 'function') {
        setInteractHold(false);
        return;
      }
      const interactKey = interactAnimationKey();
      boy.once(`${Phaser.Animations.Events.ANIMATION_COMPLETE}-${interactKey}`, () => {
        setInteractHold(false);
        this.play('boy', resolveCharacterAnimation({ walking: false, interacting: false }, 'right') as BoyAnimation);
      });
    },
    dispose(): void {
      setInteractHold(false);
      unsubscribe();
      boySheet.unbind();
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
  return characters;
}
