import { createGardenLayout } from './GardenLayout';
import { createDefaultState, saveState, type GameState } from '../room/gameState';

export const LOOK_OUTSIDE_JOURNAL = 'Looked out of the door';
export const LOOK_OUTSIDE_LINE = 'Golden daylight, a garden path and the long road beyond.';

export interface OutsideWorld {
  destroy(): void;
}

export interface OutsideViewOptions {
  host: HTMLElement;
  state: GameState;
  onBack: () => void;
  /** Mounts the garden world (Phaser) into the viewport; given a throwaway state so the boy stays put. */
  createWorld: (viewport: HTMLElement, gardenState: GameState) => OutsideWorld;
}

export interface OutsideView {
  root: HTMLElement;
  close(): void;
}

/** LOOK OUTSIDE: the garden in the game frame with the boy's line and a back button. Leaves the boy untouched. */
export function createOutsideView(options: OutsideViewOptions): OutsideView {
  const { host, state } = options;
  const layout = createGardenLayout({ dialogue: [LOOK_OUTSIDE_LINE] });
  layout.destroy();

  const action = document.createElement('div');
  action.className = 'room__action';
  action.setAttribute('data-region', 'action');
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'action-bar__button';
  back.setAttribute('data-action', 'back');
  back.setAttribute('aria-label', 'Back to the room');
  back.textContent = 'BACK';
  action.appendChild(back);
  layout.root.querySelector('.room__frame')!.appendChild(action);

  const roomScreen = host.querySelector<HTMLElement>('[data-room-screen]');
  if (roomScreen) roomScreen.hidden = true;
  host.appendChild(layout.root);

  if (!state.journal.includes(LOOK_OUTSIDE_JOURNAL)) state.journal.push(LOOK_OUTSIDE_JOURNAL);
  // Saved on open so a reload while looking outside reopens this view.
  state.screen = 'outside';
  saveState(state);

  const world = options.createWorld(layout.viewport, createDefaultState());

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    world.destroy();
    layout.root.remove();
    if (roomScreen) roomScreen.hidden = false;
    // BACK returns to the room and saves it as the screen.
    state.screen = 'room';
    saveState(state);
    options.onBack();
  };
  back.addEventListener('click', close);
  return { root: layout.root, close };
}
