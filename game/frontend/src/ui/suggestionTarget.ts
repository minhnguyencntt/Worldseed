import { boysRoom } from '../room/rooms/boysRoom';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { winterRoom } from '../room/rooms/winterRoom';
import { villageRoom } from '../room/rooms/villageRoom';

/** The screens a suggestion can be made on. */
export type SuggestionScreen = 'room' | 'garden' | 'winter' | 'village' | 'outside';

/** The four actions offered in the dialog, in display order. */
export const SUGGESTION_ACTION_CHOICES = ['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING'] as const;
export type SuggestionTargetAction = (typeof SUGGESTION_ACTION_CHOICES)[number];

/** A selectable thing in the dialog. The "anything here" choice has an empty id. */
export interface SuggestionChoice {
  id: string;
  name: string;
}

export interface SuggestionTarget {
  screen: SuggestionScreen;
  screenName: string;
  /** The open object or door, when one was given and it exists on this screen. */
  object?: SuggestionChoice;
  /** Every object on the screen, then "anything here" with an empty id. */
  choices: SuggestionChoice[];
  actions: readonly SuggestionTargetAction[];
}

const ANYTHING_HERE: SuggestionChoice = { id: '', name: 'Anything here' };

// The outside screen is the garden seen from the door; its only object is the door back to the room.
const OUTSIDE_OBJECTS: readonly SuggestionChoice[] = [{ id: 'door', name: 'Door' }];

const SCREENS: Record<SuggestionScreen, { name: string; objects: readonly SuggestionChoice[] }> = {
  room: { name: boysRoom.name, objects: boysRoom.objects.map((o) => ({ id: o.id, name: o.name })) },
  garden: { name: gardenRoom.name, objects: gardenRoom.objects.map((o) => ({ id: o.id, name: o.name })) },
  winter: { name: winterRoom.name, objects: winterRoom.objects.map((o) => ({ id: o.id, name: o.name })) },
  village: { name: villageRoom.name, objects: villageRoom.objects.map((o) => ({ id: o.id, name: o.name })) },
  outside: { name: 'OUTSIDE VIEW', objects: OUTSIDE_OBJECTS },
};

/** Builds the dialog target for a screen, with an optional open object or door. */
export function buildSuggestionTarget(screen: SuggestionScreen, objectId?: string): SuggestionTarget {
  const { name, objects } = SCREENS[screen];
  const object = objectId === undefined ? undefined : objects.find((o) => o.id === objectId);
  return {
    screen,
    screenName: name,
    object: object ? { ...object } : undefined,
    choices: [...objects.map((o) => ({ ...o })), { ...ANYTHING_HERE }],
    actions: SUGGESTION_ACTION_CHOICES,
  };
}
