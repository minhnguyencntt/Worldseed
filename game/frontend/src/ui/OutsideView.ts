import { createGardenLayout } from './GardenLayout';
import { createWinterLayout } from './WinterLayout';
import { createDefaultState, saveState, type GameState } from '../room/gameState';

export const LOOK_OUTSIDE_JOURNAL = 'Looked out of the door';
export const LOOK_OUTSIDE_LINE = 'Golden daylight, a garden path and the long road beyond.';
export const LOOK_OUTSIDE_WINTER_LINE = 'Snow on the garden, lights on the path and the cottage glowing.';

/** Which world LOOK OUTSIDE shows: the garden (default) or the winter garden. */
export type OutsideWorldId = 'garden' | 'winter';

export interface OutsideWorld {
  destroy(): void;
}

export interface OutsideViewOptions {
  host: HTMLElement;
  state: GameState;
  onBack: () => void;
  /** Mounts the world (Phaser) into the viewport; given a throwaway state so the boy stays put. */
  createWorld: (viewport: HTMLElement, gardenState: GameState) => OutsideWorld;
  /** Defaults to the garden. */
  world?: OutsideWorldId;
}

export interface OutsideView {
  root: HTMLElement;
  close(): void;
}

/** LOOK OUTSIDE: the garden or the winter garden in the game frame with the boy's line and a back button. Leaves the boy untouched. */
export function createOutsideView(options: OutsideViewOptions): OutsideView {
  const { host, state } = options;
  const winter = options.world === 'winter';
  const winterLayout = winter ? createWinterLayout({ dialogue: [LOOK_OUTSIDE_WINTER_LINE] }) : null;
  const gardenLayout = winter ? null : createGardenLayout({ dialogue: [LOOK_OUTSIDE_LINE] });
  const layout = winterLayout ?? gardenLayout!;
  if (gardenLayout) gardenLayout.destroy();

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'action-bar__button';
  back.setAttribute('data-action', 'back');
  back.setAttribute('aria-label', 'Back to the room');
  back.textContent = 'BACK';
  if (winterLayout) {
    // the winter layout already has its one action zone
    winterLayout.action.appendChild(back);
  } else {
    const action = document.createElement('div');
    action.className = 'room__action';
    action.setAttribute('data-region', 'action');
    action.appendChild(back);
    layout.root.querySelector('.room__frame')!.appendChild(action);
  }

  const roomScreen = host.querySelector<HTMLElement>('[data-room-screen]');
  if (roomScreen) roomScreen.hidden = true;
  // The winter view sits in a wrapper so the screen's root is a descendant of the view root; display:contents
  // keeps the wrapper out of the layout, so the screen sizes as it does when mounted directly.
  let root = layout.root;
  if (winterLayout) {
    root = document.createElement('div');
    root.setAttribute('data-outside-view', '');
    root.style.display = 'contents';
    root.appendChild(layout.root);
  }
  host.appendChild(root);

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
    winterLayout?.destroy();
    root.remove();
    if (roomScreen) roomScreen.hidden = false;
    // BACK returns to the room and saves it as the screen.
    state.screen = 'room';
    saveState(state);
    options.onBack();
  };
  back.addEventListener('click', close);
  return { root, close };
}
