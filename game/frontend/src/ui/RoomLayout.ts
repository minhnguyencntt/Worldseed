import './room.css';
import { createSignboard } from './Signboard';
import { createDialogue } from './Dialogue';

export interface RoomLayoutText {
  title: string;
  subtitle: string;
  dialogue: string;
  button: string;
  onStart: () => void;
}

export interface RoomLayout {
  root: HTMLElement;
  /** Host for the room scene (game world layer). */
  viewport: HTMLElement;
  button: HTMLButtonElement;
  destroy(): void;
}

/** Room screen: signboard, wooden-framed viewport, dialogue panel and one gold button. */
export function createRoomLayout(text: RoomLayoutText): RoomLayout {
  const root = document.createElement('main');
  root.className = 'room';
  root.setAttribute('data-room-screen', '');

  const frame = document.createElement('div');
  frame.className = 'room__frame';

  const board = createSignboard(text.title, text.subtitle);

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
  const dialogue = createDialogue(text.dialogue);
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
  action.appendChild(button);

  frame.append(board.root, viewportRegion, dialogueRegion, action);
  root.appendChild(frame);
  return { root, viewport, button, destroy: () => dialogue.destroy() };
}
