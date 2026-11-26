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
import { createBoyWalkController } from './boyWalkController';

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
  private walking = false;
  private boyX = 0;
  private readonly boyWalk = createBoyWalkController();
  private readonly walkDriver: WalkDriver = {
    select: (id, bounds) => {
      this.pendingTargetId = id;
      this.pendingTargetBounds = bounds;
    },
    setTarget: (x) => {
      // A replaced target overwrites pendingTargetId through select, so the abandoned id never reports.
      this.boyWalk.setTarget(this.pendingTargetId ?? '', x);
    },
    start: () => {
      this.walking = true;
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
    this.characters = createCharacters(this, scene.characters ?? [], manifest, resolve, this.inputLayer);
    this.transitions = createTransitions(this);
    this.onStateChange();
    playSceneTransition(createPhaserEffectContext(this, resolve), scene);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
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

  // Arrival: report the clicked object once with its id and bounds, then play interact.
  private onBoyArrive(id: string): void {
    if (this.pendingTargetId !== id) return;
    const bounds = this.pendingTargetBounds;
    this.pendingTargetId = null;
    this.pendingTargetBounds = null;
    this.characters?.play('boy', 'interact', () => this.characters?.play('boy', 'idle'));
    if (bounds) phaserToReact.emit('objectClick', { id, bounds });
  }

  onStateChange(): void {
    const state = this.readState();
    if (!state) return;
    this.build?.sync(state, useGameStore.getState().focusedObjectId);
  }
}
