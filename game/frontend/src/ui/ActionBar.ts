import type { GameState, StateStore } from '../room/gameState';
import { inspect, loot, lookUnder, search } from '../room/interactions';
import type { Room } from '../room/types';
import type { BookshelfChoice } from './bookshelfCloseUp';

export interface ActionBarOptions {
  room: Room;
  /** Game state store: actions save through it at once. Preferred over `state`. */
  store?: StateStore;
  /** Bare game state, used when no store is attached (changes are not saved). */
  state?: GameState;
  say: (text: string) => void;
  /** Called with the open object id, or null when closed. */
  onChange?: (objectId: string | null) => void;
  /** Called with the opened object when WHAT NEXT? is tapped. Changes no game state. */
  onWhatNext?: (object: Room['objects'][number]) => void;
  /** Called with the window when OPEN is tapped. Changes no game state here. */
  onOpenWindow?: (object: Room['objects'][number]) => void;
  /** Called with the table when LOOK AT SCREEN is tapped. Changes no game state here. */
  onLookAtScreen?: (object: Room['objects'][number]) => void;
  /** Called with the choice and the bookshelf when LOOK AT CRYSTAL / LOOK AT DRAGON is tapped. Changes no game state here. */
  onLookCloseup?: (choice: BookshelfChoice, object: Room['objects'][number]) => void;
  /** WATER on the flower pot while a seed is planted in it: applies the watering rule and returns the boy's line. */
  onWater?: () => string;
}

export interface ActionBar {
  root: HTMLElement;
  open(objectId: string): void;
  close(): void;
  /** The object whose controls are showing, or null when none is open. */
  openObjectId(): string | null;
  destroy(): void;
}

const ACTIONS = ['inspect', 'search', 'loot'] as const;

/** Inspect / Search / Loot / What next? controls for one tapped object. Empty until an object is opened. */
export function createActionBar(options: ActionBarOptions): ActionBar {
  const { room } = options;
  const state: GameState | StateStore = options.store ?? options.state!;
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
      const makeButton = (action: string, label: string, onTap: () => void) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'action-bar__button';
        b.setAttribute('data-action', action);
        b.textContent = label;
        b.addEventListener('click', onTap);
        return b;
      };
      const object = room.objects.find((o) => o.id === objectId);
      const lookUnderButtons = object?.lookUnder
        ? [
            makeButton('look-under', 'LOOK UNDER', () => {
              if (!alive || !current) return;
              options.say(lookUnder(room, state, current).text);
            }),
          ]
        : [];
      // OPEN is the window's own action: no other object offers it.
      const openButtons =
        objectId === 'window'
          ? [
              makeButton('open', 'OPEN', () => {
                const target = room.objects.find((o) => o.id === current);
                if (!alive || !target) return;
                options.onOpenWindow?.(target);
              }),
            ]
          : [];
      // LOOK AT SCREEN is the Game Shell's own action: only the table offers it.
      const lookAtScreenButtons =
        objectId === 'table'
          ? [
              makeButton('look-at-screen', 'LOOK AT SCREEN', () => {
                const target = room.objects.find((o) => o.id === current);
                if (!alive || !target) return;
                options.onLookAtScreen?.(target);
              }),
            ]
          : [];
      // LOOK AT CRYSTAL and LOOK AT DRAGON are the bookshelf's own actions: no other object offers them.
      const bookshelfButtons =
        objectId === 'bookshelf'
          ? (['crystal', 'dragon'] as BookshelfChoice[]).map((choice) =>
              makeButton(`look-${choice}`, `LOOK AT ${choice.toUpperCase()}`, () => {
                const target = room.objects.find((o) => o.id === current);
                if (!alive || !target) return;
                options.onLookCloseup?.(choice, target);
              }),
            )
          : [];
      // WATER is the flower pot's own action: offered while a seed is planted in the pot (it stays after watering).
      const onWater = options.onWater;
      const potPlanted = (options.store ? options.store.state : options.state)?.pot === 'planted';
      const waterButtons =
        objectId === 'pot' && potPlanted && onWater
          ? [
              makeButton('water', 'WATER', () => {
                if (!alive || !current) return;
                options.say(onWater());
              }),
            ]
          : [];
      root.replaceChildren(
        ...ACTIONS.map((a) => makeButton(a, a.toUpperCase(), () => run(a))),
        ...openButtons,
        ...lookUnderButtons,
        ...lookAtScreenButtons,
        ...bookshelfButtons,
        ...waterButtons,
        makeButton('what-next', 'WHAT NEXT?', () => {
          const object = room.objects.find((o) => o.id === current);
          if (!alive || !object) return;
          options.onWhatNext?.(object);
        }),
      );
      options.onChange?.(objectId);
    },
    close,
    openObjectId: () => current,
    destroy() {
      alive = false;
      root.replaceChildren();
    },
  };
}
