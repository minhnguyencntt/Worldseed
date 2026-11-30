import Phaser from 'phaser';
import type { GameState } from '@game/state/types';
import type { SceneObject } from '@game/entities/SceneObject';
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
import { BOY_SHEET_TEXTURE } from './boyAnimations';
import {
  advanceBoyWalk, cancelBoyWalk, clearPendingWalk, createBoyWalkSession, findBoySprite, getPendingWalk,
  playArrivalInteract, reportBoyPosition, selectPendingWalk, setBoyX, setPendingWalkX, startBoyWalk, withBoySpritePlayHeld,
  nearestFloorPoint,
  type BoyWalkDeps, type BoyWalkScene, type BoyWalkSession, type WalkFacing,
} from './boyWalk';
import { BOY_FEET_Y } from '../layout/roomLayout';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { setTuneEnabled, startTuneOnce, TUNE_KEY } from './tuneGuard';
import { createStepper, type Stepper } from './stepSounds';
import { installBoyDebugHook } from './boyDebug';
import { applyBoyDepth } from './depthSort';

export { FALLBACK_KEY, TRANSITION_FADE_MS };

// Places the boy at the saved x (clamped to the floor band) and facing from the session store. The save holds no y, so y is BOY_FEET_Y clamped to the band. With no saved boy, or a non-finite saved x, the default position stays.
export function restoreBoyFromSession(scene: BoyWalkScene & { boy: { y?: number } }): void {
  const saved = useSessionStore.getState().boy;
  if (!saved) return;
  const p = nearestFloorPoint(saved.x, BOY_FEET_Y);
  if (!p) return;
  setBoyX(scene, p.x);
  scene.boy.y = p.y;
  scene.boy.facing = saved.facing === 'left' ? 'left' : 'right';
}

// Reads game state from the shared Zustand store; never keeps its own copy of GameState.
export class BootScene extends Phaser.Scene implements BoyWalkScene {
  private unsubscribe: Unsubscribe | null = null;
  private unsubscribeTune: (() => void) | null = null;
  private preloader: Preloader | null = null;
  private build: SceneBuild | null = null;
  // Public so startBoyWalk can play the walk clip through BoyWalkScene.
  characters: Characters | null = null;
  private transitions: Transitions | null = null;
  private inputLayer: InputLayer | null = null;
  // boy.x is stored here and copied onto the sprite. Walk steps assign it only from boyWalk.ts.
  readonly boy: BoyWalkDeps = (() => {
    const scene = this;
    let x = 0;
    return {
      get x() { return x; },
      set x(value: number) {
        x = value;
        const sprite = scene.boySheetSprite();
        if (sprite) sprite.x = value;
      },
      // Feet y is the sprite's y (its origin is at the feet); boyWalk.ts writes it through writeBoyY.
      get y() { return scene.boySheetSprite()?.y; },
      set y(value: number | undefined) {
        const sprite = scene.boySheetSprite();
        if (sprite && value !== undefined) sprite.y = value;
      },
      facing: 'right' as WalkFacing,
      // The character layer receives the walk; its numeric path re-enters startBoyWalk, which returns at once for this walk.
      // boy.x still moves only in advanceBoyWalk, so this forward is not a second mover.
      walkTo: (toX: number, onArrive: () => void): void => {
        const characters = scene.characters;
        // Doubles that expose only play or interact keep the older chain: arrival then comes from update alone.
        if (characters && typeof characters.walkTo === 'function') characters.walkTo(toX, onArrive);
      },
    };
  })();
  readonly session: BoyWalkSession = createBoyWalkSession();
  // Footsteps play only through advanceBoyWalk; this stepper is created once and reset on arrival and cancel.
  readonly stepper: Stepper = createStepper();
  private onBoyPreloadComplete: Unsubscribe | null = null;
  private boySheetBuilt: Phaser.GameObjects.Sprite | null = null;
  // The x of the last floor walk (walkToX); window.__boyDebug reads it.
  lastWalkToX: number | undefined = undefined;
  // Clicks: select records the object, setTarget records its walk x, start runs startBoyWalk (its arrival calls arrive).
  // A new start replaces the pending walk record, so any earlier walk's arrival is a no-op and motion follows the newest target.
  private readonly walkDriver: WalkDriver = {
    // An object click clears the active object: it is set only on arrival.
    select: (id, bounds) => {
      useGameStore.getState().setFocusedObject(null);
      selectPendingWalk(this, id, bounds);
    },
    setTarget: (x) => setPendingWalkX(this, x),
    // Floor click: a numeric walk has no object to arrive at.
    walkToX: (x, y) => {
      this.lastWalkToX = x;
      // startBoyWalk rejects a non-finite x and runs no action on arrival; y is the feet y inside the floor band.
      startBoyWalk(this, x, (): void => {}, y);
    },
    // Floor click cancels any pending object arrival before walkToX (including ARRIVAL_PX no-ops).
    clearPendingWalk: () => {
      cancelBoyWalk(this.session);
      clearPendingWalk(this);
    },
    start: (target, onArrive) => {
      this.walkTo(target, onArrive);
    },
    arrive: (target) => this.arriveAt(target),
  };

  constructor() {
    super('BootScene');
  }

  // The scene is the boy's walk deps: x, facing and walkTo read and write the boy held on this.boy.
  get x(): number {
    return this.boy.x;
  }

  set x(value: number) {
    setBoyX(this, value);
  }

  get facing(): WalkFacing {
    return this.boy.facing;
  }

  set facing(value: WalkFacing) {
    this.boy.facing = value;
  }

  // Walk entry: startBoyWalk moves the boy to walkTargetX(object) or to a world x. Object arrival runs no action (the action runs once, on the overlay pick), then interact, then idle. Without an onArrive, an object's arrival goes to arriveAt; a numeric walk has no object to arrive at.
  walkTo(target: SceneObject | number, onArrive?: () => void): void {
    const fallback = typeof target === 'number' ? (): void => {} : (): void => this.arriveAt(target);
    // A numeric walk records its x for window.__boyDebug; the number itself goes to startBoyWalk unchanged.
    if (typeof target === 'number') this.lastWalkToX = target;
    startBoyWalk(this, target, onArrive ?? fallback);
  }

  // Frame step. boyWalk.ts writes boy.x; this method does not.
  update(_time: number, delta: number): void {
    advanceBoyWalk(this, delta / 1000);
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
    // A repeat create registers the store handler once: the previous one is released first.
    this.unsubscribe?.();
    this.unsubscribe = useGameStore.subscribe(() => this.onStateChange());
    const resolve = (id: string): string => this.resolveKey(id);
    // Build objects (depths via applyObjectDepth), then characters (boy depth via applyBoyDepth).
    this.build = createSceneBuild(this, resolve, scene, sceneSpec);
    this.inputLayer = createInputLayer(this.input, this.build.objects, this.cameras.main, this.walkDriver, this.game?.canvas ?? this.sys?.game?.canvas ?? null);
    this.characters = this.spawnCharacters(resolve);
    // After the boy sprite exists, place him at the authored x and refresh feet-y depth.
    setBoyX(this, scene.characters?.find((c) => c.id === 'boy')?.position.x ?? 0);
    this.refreshBoyDepth();
    installBoyDebugHook(this, window);
    restoreBoyFromSession(this);
    this.refreshBoyDepth();
    this.startBoyIdleAfterPreload();
    this.transitions = createTransitions(this);
    this.onStateChange();
    playSceneTransition(createPhaserEffectContext(this, resolve), scene);
    this.exposeBoyStateHook();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.onBoyPreloadComplete) {
        const loader = this.load;
        if (loader && typeof loader.off === 'function') loader.off('complete', this.onBoyPreloadComplete);
        this.onBoyPreloadComplete = null;
      }
      this.boySheetBuilt = null;
      this.removeBoyStateHook();
      this.tweens.killAll();
      // A walk still in flight is stopped here, so its position is reported before the cancel.
      reportBoyPosition(this);
      cancelBoyWalk(this.session);
      clearPendingWalk(this);
      this.inputLayer?.destroy();
      this.inputLayer = null;
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.unsubscribeTune?.();
      this.unsubscribeTune = null;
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
    // Destroy releases the store subscriptions too, so a destroyed scene reacts to no later store change.
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.removeBoyStateHook();
      this.unsubscribe?.();
      this.unsubscribe = null;
      this.unsubscribeTune?.();
      this.unsubscribeTune = null;
    });
    this.subscribeTune();
    if (useSessionStore.getState().started && useUiStore.getState().soundEnabled) this.startTune();
    phaserToReact.emit('sceneReady', { sceneId: 'boot' });
  }

  // Dev and test builds only: a read-only window.__boyState with the boy's x, y, facing and animation key, for live checks.
  private exposeBoyStateHook(): void {
    if (!(import.meta.env.DEV || import.meta.env.MODE === 'test')) return;
    const scene = this;
    Object.defineProperty(window, '__boyState', {
      configurable: true,
      get: () => {
        const sprite = scene.boySheetSprite();
        return { x: scene.boy.x, y: sprite?.y, facing: scene.boy.facing, anim: sprite?.anims.currentAnim?.key };
      },
    });
  }

  // Removes the window.__boyState hook on shutdown and destroy.
  private removeBoyStateHook(): void {
    delete (window as unknown as { __boyState?: unknown }).__boyState;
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

  boySheetSprite(): Phaser.GameObjects.Sprite | undefined {
    return findBoySprite(this.characters?.sprites ?? [], scene.characters ?? [], this.boySheetBuilt, BOY_SHEET_TEXTURE);
  }

  // A walk's arrival: plays interact (idle follows it) and runs no object action. A stale arrival does nothing.
  private arriveAt(target: SceneObject): void {
    const id = target.spec.id;
    const pending = getPendingWalk(this);
    if (!pending || pending.id !== id) return;
    if (!this.onBoyArrive(id)) return;
    // Focus the arrived object so ObjectOverlay opens its action menu once; the action itself runs only on a pick.
    useGameStore.getState().setFocusedObject(id);
    playArrivalInteract(this.characters);
  }

  // Arrival: clears the pending walk and emits objectClick. Returns false when stale.
  private onBoyArrive(id: string): boolean {
    const pending = getPendingWalk(this);
    if (!pending || pending.id !== id) return false;
    clearPendingWalk(this);
    if (pending.bounds) phaserToReact.emit('objectClick', { id, bounds: pending.bounds });
    return true;
  }

  onStateChange(): void {
    const state = this.readState();
    if (!state) return;
    this.build?.sync(state, useGameStore.getState().focusedObjectId);
    // Flag changes that toggle visibleWhen keep boy depth above/below objects as before.
    this.refreshBoyDepth();
  }

  // Re-applies boyDepth(feet y) after spawn, restore, walk steps (via boyWalk), and flag sync.
  private refreshBoyDepth(): void {
    const sprite = this.boySheetSprite();
    if (sprite) applyBoyDepth(sprite);
  }

  // Every tune start goes through startTuneOnce, so the sound manager (shared across scene restarts) keeps one tune handle.
  private startTune(): void {
    if (!useUiStore.getState().soundEnabled) return;
    const manager = this.sound;
    if (!manager) return;
    // A key that is not in the audio cache is skipped silently.
    if (this.cache?.audio?.exists(TUNE_KEY) === false) return;
    startTuneOnce(manager);
  }

  // Store subscriptions that start the tune once BEGIN flips started, and pause or resume it with the sound toggle.
  private subscribeTune(): void {
    this.unsubscribeTune?.();
    let started = useSessionStore.getState().started;
    let soundOn = useUiStore.getState().soundEnabled;
    const unsubscribeSession = useSessionStore.subscribe((session) => {
      const wasStarted = started;
      started = session.started;
      if (!wasStarted && started && useUiStore.getState().soundEnabled) this.startTune();
    });
    const unsubscribeUi = useUiStore.subscribe((ui) => {
      const wasOn = soundOn;
      soundOn = ui.soundEnabled;
      if (wasOn === soundOn) return;
      // Mute pauses the stored tune and unmute resumes it; neither adds a second copy. Unmute before BEGIN has no stored tune to resume.
      setTuneEnabled(soundOn);
    });
    this.unsubscribeTune = (): void => {
      unsubscribeSession();
      unsubscribeUi();
    };
  }
}
