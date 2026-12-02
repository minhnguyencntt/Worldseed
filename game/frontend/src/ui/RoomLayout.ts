import { createInventoryPane, type InventoryPane } from './InventoryPane';
import './room.css';
import { createJourneyPane, type JourneyPane } from './JourneyPane';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import { createActionBar, type ActionBar } from './ActionBar';
import { createDoorChoice, type DoorChoice } from './DoorChoice';
import type { Room } from '../room/types';
import type { GameState, StateStore } from '../room/gameState';

export interface RoomLayoutText {
  title: string;
  subtitle: string;
  dialogue: string | string[];
  /** Door choice actions (LOOK OUTSIDE / GO OUTSIDE). */
  onLookOutside?: () => void;
  onGoOutside?: () => void;
  /** Room and state for the object controls; without them no controls are made. */
  room?: Room;
  state?: GameState;
  /** Store for the object controls: their changes are saved at once. */
  store?: StateStore;
}

export interface RoomLayout {
  root: HTMLElement;
  /** Host for the room scene (game world layer). */
  viewport: HTMLElement;
  /** Door modal; opened when the boy reaches the door. */
  doorChoice: DoorChoice;
  /** Replaces the dialogue panel text. */
  say(text: string): void;
  /** Object controls; present when room and state were given. */
  actions?: ActionBar;
  inventory?: InventoryPane;
  journey?: JourneyPane;
  destroy(): void;
}

/** Room screen: signboard, wooden-framed viewport, dialogue panel and and the door choice modal (no start button). */
export function createRoomLayout(text: RoomLayoutText): RoomLayout {
  const root = document.createElement('main');
  root.className = 'room';
  root.setAttribute('data-room-screen', '');

  const frame = document.createElement('div');
  frame.className = 'room__frame';

  const journey = text.state ? createJourneyPane({ state: text.state }) : undefined;
  const board = createSignboard(text.title, text.subtitle, journey ? () => journey.open() : undefined);

  const viewportRegion = document.createElement('section');
  viewportRegion.className = 'room__viewport-region';
  viewportRegion.setAttribute('data-region', 'viewport');
  const viewportFrame = document.createElement('div');
  viewportFrame.className = 'room__viewport-frame';
  const viewport = document.createElement('div');
  viewport.className = 'room__viewport';
  viewport.setAttribute('data-room-viewport', '');
  viewportFrame.appendChild(viewport);
  for (const c of ['tl', 'tr', 'bl', 'br']) {
    const b = document.createElement('span');
    b.className = `room__bracket room__bracket--${c}`;
    b.setAttribute('aria-hidden', 'true');
    viewportFrame.appendChild(b);
  }
  viewportRegion.appendChild(viewportFrame);

  const dialogueRegion = document.createElement('section');
  dialogueRegion.className = 'room__dialogue';
  dialogueRegion.setAttribute('data-region', 'dialogue');
  const dialogue = createDialogue('', text.store);
  // Shown in full at once (like the garden), so a saved line is never half-typed on reload.
  dialogue.setText(Array.isArray(text.dialogue) ? text.dialogue.join(' ') : text.dialogue);
  dialogueRegion.appendChild(dialogue.root);

  const action = document.createElement('div');
  action.className = 'room__action';
  action.setAttribute('data-region', 'action');
  let actions: ActionBar | undefined;
  if (text.room && (text.store || text.state)) {
    actions = createActionBar({
      room: text.room,
      store: text.store,
      state: text.state,
      say: (t) => dialogue.setText(t),
    });
    action.appendChild(actions.root);
  }
  const doorChoice = createDoorChoice({
    onLook: () => text.onLookOutside?.(),
    onGo: () => text.onGoOutside?.(),
  });

  let inventory: InventoryPane | undefined;
  if (text.state) {
    inventory = createInventoryPane({ state: text.state });
  }
  if (text.state) root.style.position = 'relative';
  // the scene column scrolls on its own; the action region keeps its own row below it so it is never pushed off screen
  const scene = document.createElement('div');
  scene.className = 'room__scene';
  scene.append(board.root, viewportRegion, dialogueRegion);
  frame.append(scene, action);
  root.appendChild(frame);
  if (inventory) root.appendChild(inventory.root);
  if (journey) root.appendChild(journey.root);
  root.append(doorChoice.root);
  root.style.position = 'relative';
  return {
    root,
    viewport,
    doorChoice,
    actions,
    inventory,
    journey,
    say: (t) => dialogue.setText(t),
    destroy: () => {
      actions?.destroy();
      inventory?.destroy();
      journey?.destroy();
      doorChoice.destroy();
      dialogue.destroy();
    },
  };
}
