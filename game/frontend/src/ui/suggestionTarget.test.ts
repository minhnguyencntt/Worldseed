import { describe, expect, it } from 'vitest';
import { boysRoom } from '../room/rooms/boysRoom';
import { gardenRoom } from '../room/rooms/gardenRoom';
import { SUGGESTION_ACTION_CHOICES, buildSuggestionTarget } from './suggestionTarget';

const ACTIONS = ['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING'];

describe('buildSuggestionTarget', () => {
  it('offers the four actions in order', () => {
    expect(SUGGESTION_ACTION_CHOICES).toEqual(ACTIONS);
    for (const screen of ['room', 'garden', 'outside'] as const) {
      expect(buildSuggestionTarget(screen).actions).toEqual(ACTIONS);
    }
  });

  describe('room', () => {
    it('names the screen and lists every object plus anything here, without an open object', () => {
      const t = buildSuggestionTarget('room');
      expect(t.screen).toBe('room');
      expect(t.screenName).toBe(boysRoom.name);
      expect(t.object).toBeUndefined();
      const real = t.choices.filter((c) => c.id !== '');
      expect(real.map((c) => c.id).sort()).toEqual(boysRoom.objects.map((o) => o.id).sort());
      const here = t.choices.filter((c) => c.id === '');
      expect(here).toHaveLength(1);
    });

    it('lists the door among the room objects', () => {
      const t = buildSuggestionTarget('room');
      expect(t.choices.some((c) => c.id === 'door')).toBe(true);
    });

    it('keeps the open object when one is given', () => {
      const t = buildSuggestionTarget('room', 'wardrobe');
      expect(t.screenName).toBe(boysRoom.name);
      expect(t.object).toEqual({ id: 'wardrobe', name: 'Wardrobe' });
      expect(t.choices.some((c) => c.id === 'wardrobe')).toBe(true);
      expect(t.choices.some((c) => c.id === '')).toBe(true);
      expect(t.actions).toEqual(ACTIONS);
    });

    it('opens the door as an object', () => {
      const t = buildSuggestionTarget('room', 'door');
      expect(t.object).toEqual({ id: 'door', name: 'Door' });
    });
  });

  describe('garden', () => {
    it('names the garden and always offers anything here with an empty objectId', () => {
      const t = buildSuggestionTarget('garden');
      expect(t.screen).toBe('garden');
      expect(t.screenName).toBe(gardenRoom.name);
      expect(t.object).toBeUndefined();
      expect(t.choices.filter((c) => c.id !== '').map((c) => c.id).sort()).toEqual(
        gardenRoom.objects.map((o) => o.id).sort(),
      );
      expect(t.choices.filter((c) => c.id === '')).toHaveLength(1);
    });

    it('keeps an open garden object', () => {
      const first = gardenRoom.objects[0];
      if (!first) return;
      const t = buildSuggestionTarget('garden', first.id);
      expect(t.object).toEqual({ id: first.id, name: first.name });
    });
  });

  describe('outside', () => {
    it('names the outside screen and offers only anything here when it has no objects', () => {
      const t = buildSuggestionTarget('outside');
      expect(t.screen).toBe('outside');
      expect(t.screenName.length).toBeGreaterThan(0);
      expect(t.object).toBeUndefined();
      expect(t.choices.filter((c) => c.id === '')).toHaveLength(1);
    });

    it('opens the door on the outside screen', () => {
      const t = buildSuggestionTarget('outside', 'door');
      expect(t.object?.id).toBe('door');
      expect(t.choices.some((c) => c.id === '')).toBe(true);
    });
  });

  it('anything here has an empty objectId and a readable name', () => {
    const here = buildSuggestionTarget('room').choices.find((c) => c.id === '');
    expect(here?.id).toBe('');
    expect(here?.name).toMatch(/anything/i);
  });
});
