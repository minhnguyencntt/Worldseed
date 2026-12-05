import './room.css';
import './village.css';
import winterPortraitUrl from '../art/winter-boy-portrait.png';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';
import type { StateStore } from '../room/gameState';

export const VILLAGE_TITLE = 'THE VILLAGE';
export const VILLAGE_SUBTITLE = 'WINTER MARKET • SNOW ON THE ROOFS';
/** Shown in full when the boy arrives in the village, one after another in the dialogue box. */
export const VILLAGE_ARRIVAL_LINES = [
  'THE VILLAGE IS BUSY WITH SHOPPERS AND SNOW.',
  'THE WINTER GATE IS ON THE RIGHT. I CAN GO BACK ANY TIME.',
];

export interface VillageLayoutText {
  dialogue: string[];
  /** Store that saves the dialogue line shown in the village screen. */
  store?: StateStore;
  onWalk?(): void;
  onShell?(): void;
}

export interface VillageLayout {
  root: HTMLElement;
  /** Host for the village scene (game world layer). */
  viewport: HTMLElement;
  /** The one action zone: holds only the WALK and SHELL buttons. */
  action: HTMLElement;
  say(text: string): void;
  destroy(): void;
}

function actionButton(action: 'walk' | 'shell', label: string, onPress: (() => void) | undefined): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'village__button';
  button.setAttribute('data-action', action);
  button.textContent = label;
  button.addEventListener('click', () => onPress?.());
  return button;
}

/** Village screen: signboard, wooden-framed viewport, boy portrait in the dialogue, WALK and SHELL in one action zone. */
export function createVillageLayout(text: VillageLayoutText): VillageLayout {
  const root = document.createElement('main');
  root.className = 'room village';
  root.setAttribute('data-village-screen', '');

  const frame = document.createElement('div');
  frame.className = 'room__frame';

  const board = createSignboard(VILLAGE_TITLE, VILLAGE_SUBTITLE);

  const viewportRegion = document.createElement('section');
  viewportRegion.className = 'room__viewport-region';
  viewportRegion.setAttribute('data-region', 'viewport');
  const viewportFrame = document.createElement('div');
  viewportFrame.className = 'room__viewport-frame';
  const viewport = document.createElement('div');
  viewport.className = 'room__viewport';
  viewport.setAttribute('data-village-viewport', '');
  viewportFrame.appendChild(viewport);
  for (const c of ['tl', 'tr', 'bl', 'br']) {
    const b = document.createElement('span');
    b.className = `room__bracket room__bracket--${c}`;
    b.setAttribute('aria-hidden', 'true');
    viewportFrame.appendChild(b);
  }
  viewportRegion.appendChild(viewportFrame);

  const dialogueRegion = document.createElement('section');
  dialogueRegion.className = 'room__dialogue room__dialogue--fill';
  dialogueRegion.setAttribute('data-region', 'dialogue');
  const dialogue = createDialogue('', text.store);
  // The boy's portrait replaces the default one in the dialogue box.
  dialogue.root.querySelector<HTMLImageElement>('img[data-dialogue-portrait]')!.src = winterPortraitUrl;
  dialogue.setText(text.dialogue.join(' ')); // shown in full at once, never half-typed
  dialogueRegion.appendChild(dialogue.root);

  const action = document.createElement('div');
  action.className = 'room__action village__actions';
  action.setAttribute('data-region', 'action');
  action.append(
    actionButton('walk', 'WALK', text.onWalk),
    actionButton('shell', 'SHELL', text.onShell),
  );

  // The signboard sits above the scene column, as in the room; the column scrolls when the dialogue needs more room,
  // and the action zone keeps its own row beneath it.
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
      root.remove();
    },
  };
}
