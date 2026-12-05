import { createInventoryPane, type InventoryPane } from './InventoryPane';
import './room.css';
import { createJourneyPane, type JourneyPane } from './JourneyPane';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import { createActionBar, type ActionBar } from './ActionBar';
import { createDoorChoice, LOCKED_LINE, type DoorChoice } from './DoorChoice';
import { openSuggestionDialog, type SuggestionDialog } from './SuggestionDialog';
import { listRecentSuggestions, postSuggestion } from './suggestionsClient';
import type { Room } from '../room/types';
import type { GameState, StateStore } from '../room/gameState';
import type { BookshelfChoice } from './bookshelfCloseUp';

export interface RoomLayoutText {
  title: string;
  subtitle: string;
  dialogue: string | string[];
  /** Door choice actions (LOOK OUTSIDE / GO OUTSIDE). */
  onLookOutside?: () => void;
  onGoOutside?: () => void;
  /** Door lock: whether the boy may go outside, and the journal hook for a locked try. */
  isDoorUnlocked?: () => boolean;
  onDoorLockedTry?: () => void;
  /** Room and state for the object controls; without them no controls are made. */
  room?: Room;
  state?: GameState;
  /** Store for the object controls: their changes are saved at once. */
  store?: StateStore;
  /** OPEN on the window: the caller shows the open-window view. */
  onOpenWindow?: (object: Room['objects'][number]) => void;
  /** LOOK AT SCREEN on the table: the caller shows the Game Shell close-up. */
  onLookAtScreen?: (object: Room['objects'][number]) => void;
  /** LOOK AT CRYSTAL / LOOK AT DRAGON on the bookshelf: the caller shows the close-up. */
  onLookCloseup?: (choice: BookshelfChoice, object: Room['objects'][number]) => void;
  /** WATER on the flower pot: applies the watering rule and returns the boy's line. */
  onWater?: () => string;
  /** Backpack USE in the room: the place the boy is at for usable items, and the caller's use of the item. */
  inventoryPlace?: () => string;
  onInventoryUse?: (itemId: string) => void;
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
  // On short phone screens the scene column scrolls, so a line can start below its visible
  // bottom: scroll the column just enough that the whole dialogue panel sits above the action bar.
  const keepDialogueInView = () => {
    const scene = dialogueRegion.parentElement;
    if (!scene) return;
    const sceneBox = scene.getBoundingClientRect();
    const dialogueBox = dialogueRegion.getBoundingClientRect();
    if (dialogueBox.bottom > sceneBox.bottom) scene.scrollTop += dialogueBox.bottom - sceneBox.bottom;
  };
  const showLine = (line: string) => {
    dialogue.setText(line);
    keepDialogueInView();
  };

  const action = document.createElement('div');
  action.className = 'room__action';
  action.setAttribute('data-region', 'action');
  let actions: ActionBar | undefined;
  let suggestion: SuggestionDialog | undefined;
  let alive = true;
  if (text.room && (text.store || text.state)) {
    const room = text.room;
    actions = createActionBar({
      room,
      store: text.store,
      state: text.state,
      say: (t) => showLine(t),
      onOpenWindow: text.onOpenWindow,
      onLookAtScreen: text.onLookAtScreen,
      onLookCloseup: text.onLookCloseup,
      onWater: text.onWater,
      onWhatNext: (object) => {
        // Shows the latest ideas first, then the dialog; SEND saves the idea and says so in the dialogue.
        const target = { screen: 'room' as const, roomId: room.id, objectId: object.id };
        void listRecentSuggestions(target).then((recent) => {
          if (!alive) return;
          suggestion?.close();
          suggestion = openSuggestionDialog({
            screen: 'room',
            objectId: object.id,
            recent,
            onSend: async ({ objectId, action, prompt }) => {
              await postSuggestion({ ...target, objectId, action, prompt });
              if (alive) showLine('Your idea was saved.');
            },
          });
        });
      },
    });
    action.appendChild(actions.root);
  }
  const doorChoice = createDoorChoice({
    onLook: () => text.onLookOutside?.(),
    onGo: () => text.onGoOutside?.(),
    // The locked line is also the dialogue panel's line, so it stays after the door choice is closed.
    onLocked: () => {
      showLine(LOCKED_LINE);
      text.onDoorLockedTry?.();
    },
    isUnlocked: () => text.isDoorUnlocked?.() ?? true,
  });

  let inventory: InventoryPane | undefined;
  if (text.state) {
    inventory = createInventoryPane({ state: text.state, place: text.inventoryPlace, onUse: text.onInventoryUse });
  }
  if (text.state) root.style.position = 'relative';
  // the scene column scrolls on its own; the signboard sits above it so no scroll can push it under the HUD button row,
  // and the action region keeps its own row below the scene so it is never pushed off screen
  const scene = document.createElement('div');
  scene.className = 'room__scene';
  scene.append(viewportRegion, dialogueRegion);
  frame.append(board.root, scene, action);
  // The action bar can change height (a second row of buttons) without the line changing: keep the line in view then too.
  const sceneResize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => keepDialogueInView());
  sceneResize?.observe(scene);
  root.appendChild(frame);
  if (inventory) root.appendChild(inventory.root);
  if (journey) root.appendChild(journey.root);
  root.append(doorChoice.root);
  root.style.position = 'relative';
  // The opening line can be taller than a 320x568 screen leaves: once the room is on screen,
  // scroll the scene so the whole panel shows (a line that already fits does not move).
  requestAnimationFrame(keepDialogueInView);
  return {
    root,
    viewport,
    doorChoice,
    actions,
    inventory,
    journey,
    say: (t) => showLine(t),
    destroy: () => {
      alive = false;
      sceneResize?.disconnect();
      suggestion?.close();
      actions?.destroy();
      inventory?.destroy();
      journey?.destroy();
      doorChoice.destroy();
      dialogue.destroy();
    },
  };
}
