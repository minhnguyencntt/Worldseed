import { createInventoryPane, type InventoryPane } from './InventoryPane';
import './room.css';
import { createJourneyPane, type JourneyPane } from './JourneyPane';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import { createActionBar, type ActionBar } from './ActionBar';
import type { Room } from '../room/types';
import type { GameState } from '../room/gameState';

export interface RoomLayoutText {
  title: string;
  subtitle: string;
  dialogue: string | string[];
  button: string;
  onStart: () => void;
  /** Room and state for the object controls; without them no controls are made. */
  room?: Room;
  state?: GameState;
}

export interface RoomLayout {
  root: HTMLElement;
  /** Host for the room scene (game world layer). */
  viewport: HTMLElement;
  button: HTMLButtonElement;
  /** Replaces the dialogue panel text. */
  say(text: string): void;
  /** Object controls; present when room and state were given. */
  actions?: ActionBar;
  inventory?: InventoryPane;
  journey?: JourneyPane;
  destroy(): void;
}

/** Room screen: signboard, wooden-framed viewport, dialogue panel and one gold button. */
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
  const dialogue = createDialogue(Array.isArray(text.dialogue) ? text.dialogue.join(' ') : text.dialogue);
  dialogueRegion.appendChild(dialogue.root);

  const action = document.createElement('div');
  action.className = 'room__action';
  action.setAttribute('data-region', 'action');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'start-button';
  const label = document.createElement('span');
  label.className = 'start-button__label';
  label.textContent = text.button;
  button.appendChild(label);
  button.addEventListener('click', () => text.onStart());
  let actions: ActionBar | undefined;
  if (text.room && text.state) {
    actions = createActionBar({
      room: text.room,
      state: text.state,
      say: (t) => dialogue.setText(t),
      onChange: (id) => {
        button.hidden = id !== null;
      },
    });
    action.appendChild(actions.root);
  }
  action.appendChild(button);

  let inventory: InventoryPane | undefined;
  if (text.state) {
    inventory = createInventoryPane({ state: text.state });
  }
  if (text.state) root.style.position = 'relative';
  frame.append(board.root, viewportRegion, dialogueRegion, action);
  root.appendChild(frame);
  if (inventory) root.appendChild(inventory.root);
  if (journey) root.appendChild(journey.root);
  return {
    root,
    viewport,
    button,
    actions,
    inventory,
    journey,
    say: (t) => dialogue.setText(t),
    destroy: () => {
      actions?.destroy();
      inventory?.destroy();
      journey?.destroy();
      dialogue.destroy();
    },
  };
}
