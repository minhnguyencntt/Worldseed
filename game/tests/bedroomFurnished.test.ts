import { describe, it, expect } from 'vitest';
import { resolve } from 'node:path';
import { loadWorld, validateWorld } from '../src/content/loader';
import { parseWorldContent } from '../src/content/schema';

const WORLD_DIR = resolve(__dirname, '../src/content/worlds/the-boys-room');
const NEW_IDS = ['toy-chest', 'wardrobe', 'nightstand', 'backpack', 'poster', 'rug'];

describe('furnished bedroom data', () => {
  it('bedroom declares toy-chest, wardrobe, nightstand, backpack, poster, rug and every object has name, description, Inspect text', () => {
    // Given the loaded world and its bedroom scene
    const world = loadWorld(WORLD_DIR);
    const bedroom = world.scenes.find((s) => s.id === 'bedroom')!;
    expect(bedroom).toBeDefined();

    // Then the six ids exist
    const ids = bedroom.objects.map((o) => o.id);
    for (const id of NEW_IDS) expect(ids, `object ${id}`).toContain(id);

    // And every object has a name, a description and a non-empty Inspect text
    for (const o of bedroom.objects) {
      expect(o.name?.trim() ?? '', `name of ${o.id}`).not.toBe('');
      expect(o.description?.trim() ?? '', `description of ${o.id}`).not.toBe('');
      const inspect = o.actions.find((a) => a.id === 'inspect');
      expect(inspect, `inspect action of ${o.id}`).toBeDefined();
      const texts = (inspect?.events ?? [])
        .filter((e) => e.type === 'show_text' || e.type === 'say')
        .map((e) => (e as { text: string }).text.trim());
      expect(texts.length, `inspect text events of ${o.id}`).toBeGreaterThan(0);
      for (const t of texts) expect(t).not.toBe('');
    }

    // And the world validates and the scene parses
    expect(validateWorld(world)).toEqual([]);
    expect(parseWorldContent('scene', bedroom).ok).toBe(true);
  });
});
