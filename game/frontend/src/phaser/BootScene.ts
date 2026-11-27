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
import {
  findBoySprite,
  playArrivalInteract,
  stepWalk,
  walkThenAct,
  withBoySpritePlayHeld,
  type BoyWalkDeps,
  type WalkFacing,
  type WalkThenActDeps,
} from './boyWalk';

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
  private walking = false;
  // The boy's x lives on this deps object, which the walk driver also reads.
  private readonly boy: BoyWalkDeps = {
    x: 0,
    facing: 'right',
    walkTo: (toX, onArrive) => this.characters?.walkTo(toX, onArrive),
  };
  private readonly boyWalk = createBoyWalkController();
  // Each click-to-walk takes a new sequence number; a tween from an earlier walk that completes later does nothing.
  private walkSeq = 0;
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
      const id = this.pendingTargetId;
      if (id === null || !this.characters || typeof this.characters.walkTo !== 'function') return;
      // Each walk takes a new sequence number: a walk that completes after a later click or a shutdown does nothing.
      const seq = ++this.walkSeq;
      // Set by the arrival action: interact plays only when this walk's own arrival ran the action.
      let performed = false;
      const boy = this.boy;
      const deps: WalkThenActDeps = {
        get x() { return boy.x; },
        set x(v: number) { boy.x = v; },
        get facing() { return boy.facing; },
        set facing(v: WalkFacing) { boy.facing = v; },
        walkTo: (toX, onArrive) => boy.walkTo(toX, onArrive),
        interactThenIdle: () => {
          if (performed) playArrivalInteract(this.characters);
        },
      };
      try {
        // Facing follows the walk direction before the first step. The tween's arrival runs the action once, then interact, then idle.
        walkThenAct(
          this.pendingTargetX,
          () => {
            performed = seq === this.walkSeq && this.onBoyArrive(id);
          },
          deps,
        );
      } catch {
        // The tween could not start (a scene without tween support): update() still reports arrival from the walk controller.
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
      this.walkSeq++;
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
    // Step toward the clicked object's walk target at WALK_SPEED. Arrival stays with the controller.
    this.boy.x = stepWalk(this.boy.x, this.pendingTargetX, deltaMs);
    const { arrivedId } = this.boyWalk.update(this.boy.x, 0);
    if (arrivedId === null) return;
    this.walking = false;
    if (this.onBoyArrive(arrivedId)) playArrivalInteract(this.characters);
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

  // Arrival: the object's action runs once and objectClick is emitted. Returns false when this arrival was stale.
  // The caller plays interact after it, and idle follows only once interact completes.
  private onBoyArrive(id: string): boolean {
    // Runs once per walk: a stale or repeated arrival for an id that is no longer pending does nothing.
    if (this.pendingTargetId !== id) return false;
    this.walking = false;
    const bounds = this.pendingTargetBounds;
    this.pendingTargetId = null;
    this.pendingTargetBounds = null;
    const object = scene.objects?.find((candidate) => candidate.id === id);
    const actionId = object?.actions[0]?.id ?? 'inspect';
    performObjectAction(id, actionId);
    if (bounds) phaserToReact.emit('objectClick', { id, bounds });
    return true;
  }

  onStateChange(): void {
    const state = this.readState();
    if (!state) return;
    this.build?.sync(state, useGameStore.getState().focusedObjectId);
  }
}
