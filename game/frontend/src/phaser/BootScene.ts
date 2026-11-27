import Phaser from 'phaser';
import type { GameState } from '@game/state/types';
import { useGameStore } from '../store/gameStore';
import { phaserToReact, type Unsubscribe } from './events';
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
import { createBoyWalkController, type BoyWalkController } from './boyWalkController';
import {
  arrivalActionRan, cancelBoyWalk, clearPendingWalk, createBoyWalkSession, findBoySprite, playArrivalInteract,
  startBoyWalk, withBoySpritePlayHeld, type BoyWalkDeps, type WalkFacing,
} from './boyWalk';
import {
  boyFacing, boyWalkSelect, boyWalkSetTarget, boyWalkTo, boyWalkUpdate, boyX, takeBoyArrival,
  type BoyWalkHost, type BoyWalkSession,
} from './boyWalkScene';

export { FALLBACK_KEY };
export { TRANSITION_FADE_MS };

// Reads game state from the shared Zustand store; never keeps its own copy of GameState.
export class BootScene extends Phaser.Scene implements BoyWalkHost {
  private unsubscribe: Unsubscribe | null = null;
  private preloader: Preloader | null = null;
  private build: SceneBuild | null = null;
  private characters: Characters | null = null;
  private transitions: Transitions | null = null;
  private inputLayer: InputLayer | null = null;
  // Whether the boy is walking. The pending target itself lives in boyWalk.ts.
  walking = false;
  // The boy's x and facing live on this deps object; the walk functions in boyWalk.ts read them through the scene.
  readonly boy: BoyWalkDeps = {
    x: 0,
    facing: 'right',
    walkTo: (toX, onArrive) => this.characters?.walkTo(toX, onArrive),
  };
  readonly session: BoyWalkSession = createBoyWalkSession();
  readonly boyWalk: BoyWalkController = createBoyWalkController();
  private onBoyPreloadComplete: Unsubscribe | null = null;
  private boySheetBuilt: Phaser.GameObjects.Sprite | null = null;
  private readonly walkDriver: WalkDriver = {
    select: (id, bounds) => boyWalkSelect(this, id, bounds),
    setTarget: (x) => boyWalkSetTarget(this, x),
    start: (target, onArrive) => startBoyWalk(this, target, onArrive),
    arrive: (target) => this.arriveAt(target.spec.id),
  };

  constructor() {
    super('BootScene');
  }

  // The scene is the boy's walk deps: x, facing and walkTo read and write the boy through boyWalkScene.ts.
  get x(): number {
    return boyX(this);
  }

  set x(value: number) {
    this.boy.x = value;
  }

  get facing(): WalkFacing {
    return boyFacing(this);
  }

  set facing(value: WalkFacing) {
    this.boy.facing = value;
  }

  walkTo(toX: number, onArrive: () => void): void {
    boyWalkTo(this, toX, onArrive);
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
    this.boy.x = scene.characters?.find((c) => c.id === 'boy')?.position.x ?? 0;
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
      cancelBoyWalk(this.session);
      this.walking = false;
      clearPendingWalk(this);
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
    boyWalkUpdate(this, deltaMs);
    const { arrivedId } = this.boyWalk.update(this.boy.x, 0);
    if (arrivedId === null) return;
    this.walking = false;
    this.arriveAt(arrivedId);
  }

  // Hold createCharacters' own idle play so scene start calls play once, with repeat -1.
  private spawnCharacters(resolve: (id: string) => string): Characters {
    const { built, boySprite } = withBoySpritePlayHeld(this, BOY_SHEET_TEXTURE, () =>
      createCharacters(this, scene.characters ?? [], manifest, resolve, this.inputLayer!),
    );
    this.boySheetBuilt = boySprite;
    return built;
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
    return findBoySprite(this.characters?.sprites ?? [], scene.characters ?? [], this.boySheetBuilt, BOY_SHEET_TEXTURE);
  }

  // A walk's arrival: runs the object's action, then plays interact (idle follows it). A stale arrival does nothing.
  private arriveAt(id: string): void {
    if (this.onBoyArrive(id)) playArrivalInteract(this.characters);
  }

  // Arrival: the object's action runs once (skipped if startBoyWalk already ran it) and objectClick is emitted. Returns false when stale.
  private onBoyArrive(id: string): boolean {
    const pending = takeBoyArrival(this, id);
    if (!pending) return false;
    const object = scene.objects?.find((candidate) => candidate.id === id);
    const actionId = object?.actions[0]?.id ?? 'inspect';
    if (!arrivalActionRan(pending)) performObjectAction(id, actionId);
    if (pending.bounds) phaserToReact.emit('objectClick', { id, bounds: pending.bounds });
    return true;
  }

  onStateChange(): void {
    const state = this.readState();
    if (!state) return;
    this.build?.sync(state, useGameStore.getState().focusedObjectId);
  }
}
