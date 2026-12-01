import './room.css';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import { createInventoryButton } from './InventoryButton';

export interface GardenLayoutText {
  dialogue: string[];
  onOpenInventory?: () => void;
}

export interface GardenLayout {
  root: HTMLElement;
  /** Host for the garden scene (game world layer). */
  viewport: HTMLElement;
  bag: HTMLButtonElement;
  say(text: string): void;
  destroy(): void;
}

export const GARDEN_TITLE = 'OUTSIDE THE COTTAGE';
export const GARDEN_SUBTITLE = 'THE HOME GARDEN • STEPPING OUT';

/** Garden screen: signboard, wooden-framed viewport, dialogue and the bag button. No gold button. */
export function createGardenLayout(text: GardenLayoutText): GardenLayout {
  const root = document.createElement('main');
  root.className = 'room garden';
  root.setAttribute('data-garden-screen', '');

  const frame = document.createElement('div');
  frame.className = 'room__frame';

  const board = createSignboard(GARDEN_TITLE, GARDEN_SUBTITLE);

  const viewportRegion = document.createElement('section');
  viewportRegion.className = 'room__viewport-region';
  viewportRegion.setAttribute('data-region', 'viewport');
  const viewportFrame = document.createElement('div');
  viewportFrame.className = 'room__viewport-frame';
  const viewport = document.createElement('div');
  viewport.className = 'room__viewport';
  viewport.setAttribute('data-garden-viewport', '');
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
  const dialogue = createDialogue('');
  dialogue.setText(text.dialogue.join(' ')); // shown in full at once, never half-typed
  dialogueRegion.appendChild(dialogue.root);

  const bag = createInventoryButton({ onOpen: () => text.onOpenInventory?.() });

  frame.append(board.root, viewportRegion, dialogueRegion);
  root.append(frame, bag.root);

  return {
    root,
    viewport,
    bag: bag.root,
    say: (t) => dialogue.setText(t),
    destroy: () => {
      bag.destroy();
      dialogue.destroy();
    },
  };
}
