import type { GameState } from '../room/gameState';
import { inspect, loot, search } from '../room/interactions';
import type { Room } from '../room/types';

export interface ActionBarOptions {
  room: Room;
  state: GameState;
  say: (text: string) => void;
  /** Called with the open object id, or null when closed. */
  onChange?: (objectId: string | null) => void;
}

export interface ActionBar {
  root: HTMLElement;
  open(objectId: string): void;
  close(): void;
  destroy(): void;
}

const ACTIONS = ['inspect', 'search', 'loot'] as const;

/** Inspect / Search / Loot controls for one tapped object. Empty until an object is opened. */
export function createActionBar(options: ActionBarOptions): ActionBar {
  const { room, state } = options;
  const root = document.createElement('div');
  root.className = 'action-bar';
  root.setAttribute('data-action-bar', '');
  let current: string | null = null;
  let alive = true;

  const run = (action: (typeof ACTIONS)[number]) => {
    if (!alive || !current) return;
    const object = room.objects.find((o) => o.id === current);
    if (!object) return;
    if (action === 'inspect') options.say(inspect(room, state, object.id).text);
    else if (action === 'search') options.say(search(room, state, object.id).text);
    else {
      const res = loot(room, state, object.id);
      if (res.items.length > 0) {
        options.say(`You take the ${res.items.map((i) => i.name).join(', ')}.`);
      } else if (res.empty) {
        options.say(`The ${object.name} is empty.`);
      } else {
        options.say(`Search the ${object.name} first.`);
      }
    }
  };

  const close = () => {
    root.replaceChildren();
    root.hidden = true;
    if (current !== null) {
      current = null;
      options.onChange?.(null);
    }
  };
  root.hidden = true;

  return {
    root,
    open(objectId) {
      if (!alive || !room.objects.some((o) => o.id === objectId)) return;
      current = objectId;
      root.hidden = false;
      root.replaceChildren(
        ...ACTIONS.map((a) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'action-bar__button';
          b.setAttribute('data-action', a);
          b.textContent = a.toUpperCase();
          b.addEventListener('click', () => run(a));
          return b;
        }),
      );
      options.onChange?.(objectId);
    },
    close,
    destroy() {
      alive = false;
      root.replaceChildren();
    },
  };
}
