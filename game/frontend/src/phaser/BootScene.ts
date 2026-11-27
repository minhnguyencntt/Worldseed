import Phaser from 'phaser';
import type { GameState } from '@game/state/types';
import { useGameStore } from '../store/gameStore';
import { phaserToReact, type ObjectBounds, type Unsubscribe } from './events';
import { createTransitions, TRANSITION_FADE_MS, type Transitions } from './transitions';
import { createPhaserEffectContext } from './effectContext';
import { playSceneTransition } from '@game/engine/playSceneTransition';
import { scene, sceneSpec, manifest } from '../runtime/content';
import { resolveTextureKey } from '@game/engine/planPreload';
import { createPreloader, FALLBACK_KEY, type Preloader } from './preload';
import { createInputLayer, type InputLayer, type WalkDriver } from './input';
import { createSceneBuild, type SceneBuild } from './buildScene';
import { createCharacters, type Characters } from './characters';
import { performObjectAction } from '../runtime/objectActions';
import { BOY_SHEET_TEXTURE } from './boyAnimations';
import { createBoyWalkController } from './boyWalkController';
import { startBoyWalk } from './boyWalk';

export { FALLBACK_KEY };
export { TRANSITION_FADE_MS };

// Reads game state from the shared Zustand store; never keeps its own copy of GameState.
export class BootScene extends Phaser.Scene {
  private unsubscribe: Unsubscribe | null = null;
  private preloader: Preloader | null = null;
  private build: SceneBuild | null = null;
  private characters: Characters | null = null;
  private transitions: Transitions | null = null;
  private inputLayer: InputLayer | null = null;
  // Walk state for the boy: the clicked object id waiting for arrival, and the walk controller.
  private pendingTargetId: string | null = null;
  private pendingTargetBounds: ObjectBounds | null = null;
  private pendingTargetX = 0;
  // Each click-to-walk takes a new token; a tween from an earlier walk that completes later does nothing.
  private walkToken = 0;
  private walking = false;
  private boyX = 0;
  private readonly boyWalk = createBoyWalkController();
  private onBoyPreloadComplete: Unsubscribe | null = null;
  private boySheetBuilt: Phaser.GameObjects.Sprite | null = null;
  private readonly walkDriver: WalkDriver = {
    select: (id, bounds) => {
      this.pendingTargetId = id;
      this.pendingTargetBounds = bounds;
    },
    setTarget: (x) => {
      // A replaced target overwrites pendingTargetId through select, so the abandoned id never reports.
      this.pendingTargetX = x;
      this.boyWalk.setTarget(this.pendingTargetId ?? '', x);
    },
    start: () => {
      this.walking = true;
      const token = ++this.walkToken;
      // The tween walks the boy to the target; its completion runs the same guarded arrival as update().
      const id = this.pendingTargetId;
      const characters = this.characters;
      if (id !== null && characters && typeof characters.walkTo === 'function') {
        try {
          startBoyWalk(
            { x: this.boyX, facing: 'right', walkTo: (toX, onArrive) => characters.walkTo(toX, onArrive) },
            this.pendingTargetX,
            () => {
              if (token === this.walkToken) this.onBoyArrive(id);
            },
          );
        } catch {
          // The tween could not start (a scene without tween support): update() still reports arrival from the walk controller.
        }
      }
    },
  };

  constructor() {
    super('BootScene');
  }

  readState(): GameState | null {
    return useGameStore.getState().state;
  }

  preload(): void {
    this.preloader = createPreloader(this, scene, manifest);
  }

  // Maps an asset id to a loaded texture key, or the fallback for unknown or failed ids.
  resolveKey(id: string): string {
    return this.preloader?.resolveKey(id) ?? resolveTextureKey(id, manifest, FALLBACK_KEY);
  }

  create(): void {
    this.unsubscribe = useGameStore.subscribe(() => this.onStateChange());
    const resolve = (id: string): string => this.resolveKey(id);
    this.build = createSceneBuild(this, resolve, scene, sceneSpec);
    this.boyX = scene.characters?.find((c) => c.id === 'boy')?.position.x ?? 0;
    this.inputLayer = createInputLayer(this.input, this.build.objects, this.cameras.main, this.walkDriver);
    this.characters = this.spawnCharacters(resolve);
    this.startBoyIdleAfterPreload();
    this.transitions = createTransitions(this);
    this.onStateChange();
    playSceneTransition(createPhaserEffectContext(this, resolve), scene);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onBoyPreloadComplete) {
        const loader = this.load;
        if (loader && typeof loader.off === 'function') loader.off('complete', this.onBoyPreloadComplete);
        this.onBoyPreloadComplete = null;
      }
      this.boySheetBuilt = null;
      this.tweens.killAll();
      this.walking = false;
      this.pendingTargetId = null;
      this.pendingTargetBounds = null;
      this.inputLayer?.destroy();
      this.inputLayer = null;
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.characters?.dispose();
      this.characters = null;
      this.build?.dispose();
      this.build = null;
      this.transitions?.dispose();
      this.transitions = null;
      // Last: the sprites and objects that use the queued textures are destroyed by now.
      this.preloader?.dispose();
      this.preloader = null;
    });
    phaserToReact.emit('sceneReady', { sceneId: 'boot' });
  }

  // Phaser calls update every frame; advances the boy's walk and runs the arrival handler once.
  update(_time: number, deltaMs: number): void {
    if (!this.walking) return;
    const { x, arrivedId } = this.boyWalk.update(this.boyX, deltaMs);
    this.boyX = x;
    if (arrivedId === null) return;
    this.walking = false;
    this.onBoyArrive(arrivedId);
  }

  // Hold createCharacters' own idle play so scene start calls play once, with repeat -1.
  private spawnCharacters(resolve: (id: string) => string): Characters {
    this.boySheetBuilt = null;
    const factory = this.add;
    const original = factory?.sprite;
    if (!factory || typeof original !== 'function') {
      return createCharacters(this, scene.characters ?? [], manifest, resolve, this.inputLayer!);
    }
    const bound = original.bind(factory);
    const restore: Array<{ sprite: Phaser.GameObjects.Sprite; play: Phaser.GameObjects.Sprite['play'] }> = [];
    factory.sprite = (x: number, y: number, key: string | Phaser.Textures.Texture, frame?: string | number) => {
      const sprite = bound(x, y, key, frame);
      const textureKey = typeof key === 'string' ? key : key.key;
      if (textureKey !== BOY_SHEET_TEXTURE || typeof sprite?.play !== 'function') return sprite;
      const play = sprite.play.bind(sprite);
      sprite.play = (() => sprite) as Phaser.GameObjects.Sprite['play'];
      restore.push({ sprite, play });
      this.boySheetBuilt = sprite;
      return sprite;
    };
    try {
      return createCharacters(this, scene.characters ?? [], manifest, resolve, this.inputLayer!);
    } finally {
      factory.sprite = original;
      for (let i = 0; i < restore.length; i++) restore[i].sprite.play = restore[i].play;
    }
  }

  private startBoyIdleAfterPreload(): void {
    const loader = this.load;
    if (loader && typeof loader.isLoading === 'function' && loader.isLoading() && typeof loader.once === 'function') {
      const onComplete = (): void => {
        this.onBoyPreloadComplete = null;
        this.playBoyIdleLoop();
      };
      this.onBoyPreloadComplete = onComplete;
      loader.once('complete', onComplete);
      return;
    }
    this.playBoyIdleLoop();
  }

  private playBoyIdleLoop(): void {
    const boySprite = this.boySheetSprite();
    if (!boySprite) return;
    boySprite.play({ key: 'idle', repeat: -1 });
  }

  private boySheetSprite(): Phaser.GameObjects.Sprite | undefined {
    const sprites = this.characters?.sprites ?? [];
    if (this.boySheetBuilt && sprites.includes(this.boySheetBuilt)) return this.boySheetBuilt;
    for (let i = 0; i < sprites.length; i++) {
      const boySprite = sprites[i];
      if (boySprite?.texture?.key === BOY_SHEET_TEXTURE) return boySprite;
    }
    const specs = scene.characters ?? [];
    for (let i = 0; i < specs.length && i < sprites.length; i++) {
      if (specs[i]?.animations?.idle?.asset !== BOY_SHEET_TEXTURE) continue;
      const boySprite = sprites[i];
      const textureKey = boySprite?.texture?.key;
      if (textureKey != null && textureKey !== BOY_SHEET_TEXTURE) continue;
      return boySprite;
    }
    return undefined;
  }

  // Arrival: the object's action runs once, objectClick is emitted, then interact plays and idle waits for interact to finish.
  private onBoyArrive(id: string): void {
    // Runs once per walk: a stale or repeated arrival for an id that is no longer pending does nothing.
    if (this.pendingTargetId !== id) return;
    this.walking = false;
    const bounds = this.pendingTargetBounds;
    this.pendingTargetId = null;
    this.pendingTargetBounds = null;
    const object = scene.objects?.find((candidate) => candidate.id === id);
    const actionId = object?.actions[0]?.id ?? 'inspect';
    performObjectAction(id, actionId);
    if (bounds) phaserToReact.emit('objectClick', { id, bounds });
    const characters = this.characters;
    // Arrival used to live in create(); it is onBoyArrive. Doubles that only expose play keep the previous callback.
    if (characters && typeof characters.interactThenIdle === 'function') {
      characters.interactThenIdle();
    } else {
      characters?.play('boy', 'interact', () => characters.play('boy', 'idle'));
    }
  }

  onStateChange(): void {
    const state = this.readState();
    if (!state) return;
    this.build?.sync(state, useGameStore.getState().focusedObjectId);
  }
}
