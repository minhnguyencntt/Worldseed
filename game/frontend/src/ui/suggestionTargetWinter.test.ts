import { describe, expect, it } from 'vitest';
import { winterRoom } from '../room/rooms/winterRoom';
import { buildSuggestionTarget } from './suggestionTarget';

describe('buildSuggestionTarget on the winter screen', () => {
  it('names the winter screen as the winter garden, so WHAT NEXT? names it', () => {
    const t = buildSuggestionTarget('winter');
    expect(t.screen).toBe('winter');
    expect(t.screenName).toBe(winterRoom.name);
  });

  it('lists every winter object, then anything here with an empty id', () => {
    const t = buildSuggestionTarget('winter');
    expect(t.choices.filter((c) => c.id !== '').map((c) => c.id).sort()).toEqual(
      winterRoom.objects.map((o) => o.id).sort(),
    );
    expect(t.choices.filter((c) => c.id === '')).toHaveLength(1);
    expect(t.object).toBeUndefined();
  });

  it('keeps the cottage door as the open object when it is given', () => {
    const door = winterRoom.objects.find((o) => o.id === 'door')!;
    const t = buildSuggestionTarget('winter', 'door');
    expect(t.object).toEqual({ id: 'door', name: door.name });
  });

  it('offers the four actions like the other screens', () => {
    expect(buildSuggestionTarget('winter').actions).toEqual(['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING']);
  });
});
