import './room.css';
import winterPortraitUrl from '../art/winter-boy-portrait.png';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import type { StateStore } from '../room/gameState';

export interface WinterLayoutText {
  dialogue: string[];
  /** Store that saves the dialogue line shown in the winter screen. */
  store?: StateStore;
}

export interface WinterLayout {
  root: HTMLElement;
  /** Host for the winter scene (game world layer). */
  viewport: HTMLElement;
  /** The one action zone: empty on the winter screen, holds the BACK button in the outside view. */
  action: HTMLElement;
  say(text: string): void;
  destroy(): void;
}

export const WINTER_TITLE = 'WINTER FESTIVAL';
export const WINTER_SUBTITLE = 'THE SNOWY GARDEN • FESTIVAL NIGHT';

/** Winter screen: signboard, wooden-framed viewport, boy portrait in the dialogue, one action zone. No gold button. */
export function createWinterLayout(text: WinterLayoutText): WinterLayout {
  const root = document.createElement('main');
  root.className = 'room winter';
  root.setAttribute('data-winter-screen', '');

  const frame = document.createElement('div');
  frame.className = 'room__frame';

  const board = createSignboard(WINTER_TITLE, WINTER_SUBTITLE);

  const viewportRegion = document.createElement('section');
  viewportRegion.className = 'room__viewport-region';
  viewportRegion.setAttribute('data-region', 'viewport');
  const viewportFrame = document.createElement('div');
  viewportFrame.className = 'room__viewport-frame';
  const viewport = document.createElement('div');
  viewport.className = 'room__viewport';
  viewport.setAttribute('data-winter-viewport', '');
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
  // The boy's winter portrait replaces the default one in the dialogue box.
  dialogue.root.querySelector<HTMLImageElement>('img[data-dialogue-portrait]')!.src = winterPortraitUrl;
  dialogue.setText(text.dialogue.join(' ')); // shown in full at once, never half-typed
  dialogueRegion.appendChild(dialogue.root);

  const action = document.createElement('div');
  action.className = 'room__action';
  action.setAttribute('data-region', 'action');

  // The signboard sits above the scene column, as in the room: the column holds the viewport and dialogue, which in
  // short landscape form the two-column grid. Scrolling the column can never push the signboard under the HUD buttons.
  const scene = document.createElement('div');
  scene.className = 'room__scene';
  scene.append(viewportRegion, dialogueRegion);
  frame.append(board.root, scene, action);
  root.append(frame);

  return {
    root,
    viewport,
    action,
    say: (t) => dialogue.setText(t),
    destroy: () => {
      dialogue.destroy();
    },
  };
}
