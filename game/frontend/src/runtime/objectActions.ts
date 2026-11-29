import { evaluateAll } from '@game/systems/conditions';
import { runStep } from '@game/systems/runner';
import type { GameEvent } from '@game/state/types';
import { reactToPhaser } from '../phaser/events';
import { useGameStore } from '../store/gameStore';
import { useSessionStore } from '../store/sessionStore';
import { useUiStore } from '../store/uiStore';
import { activeStory } from './activeStory';
import { playActionSound } from './actionSounds';
import { scene } from './content';
import { notifySession } from './sessionAutosave';
import { playOutcomeSounds } from './outcomeSounds';
import { play } from './sfx';
import { playDoorSounds } from './soundActions';

// Applies an object action to the game state, then tells the Phaser runtime what to show.
// Returns the events the action produced. The void overload lets callers that only need the side effects
// (walk arrival) type a mock of this function as returning nothing; the call signature stays GameEvent[].
export function performObjectAction(objectId: string, actionId: string): GameEvent[];
export function performObjectAction(objectId: string, actionId: string): void;
export function performObjectAction(objectId: string, actionId: string): GameEvent[] {
  let events: GameEvent[] = [];
  const before = useGameStore.getState().state;
  // The action ran only when it exists and its conditions pass (the same checks runStep makes); blocked or unknown actions play no sound.
  const act = before === null ? undefined : scene.objects.find((o) => o.id === objectId)?.actions.find((a) => a.id === actionId && evaluateAll(before, a.conditions));
  const ran = act !== undefined;
  useGameStore.getState().setState((prev) => {
    const r = runStep({ scene }, prev, { type: 'action', objectId, actionId });
    events = r.events;
    return r.state;
  });
  const soundEnabled = useUiStore.getState().soundEnabled;
  if (ran && soundEnabled) playActionSound(actionId, play, soundEnabled);
  const after = useGameStore.getState().state;
  if (before !== null && after !== null) {
    if (ran && soundEnabled) {
      playDoorSounds(before, after, soundEnabled);
      playOutcomeSounds(before, after, actionId, ran, play, soundEnabled);
    }
  }
  if (after !== null) {
    // Each say or show_text event appends one log entry, in event order; the story line follows the core dialogue.
    const session = useSessionStore.getState();
    for (const e of events) {
      if (e.type === 'say') session.appendStory({ speaker: e.character, text: e.text });
      else if (e.type === 'show_text') session.appendStory({ speaker: '', text: e.text });
    }
    session.setStory(activeStory(after, scene));
  }
  notifySession();
  if (ran) reactToPhaser.emit('playAnimation', { target: 'boy', name: 'interact' });
  const go = events.find((e) => e.type === 'goto_scene');
  if (go && go.type === 'goto_scene') reactToPhaser.emit('transitionTo', { sceneId: go.scene });
  return events;
}

// Time-based guard against the Phaser pointer echo of an overlay button click.
let lastOverlayActionAt = Number.NEGATIVE_INFINITY;
export const OVERLAY_ECHO_MS = 400;
export function markOverlayAction(): void { lastOverlayActionAt = Date.now(); }
export function isOverlayEcho(): boolean { return Date.now() - lastOverlayActionAt < OVERLAY_ECHO_MS; }
