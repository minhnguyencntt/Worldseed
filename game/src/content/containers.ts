import { z } from 'zod';

export const itemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  icon: z.string(),
  pages: z.array(z.string()).optional(),
});

export const containerSchema = z.object({
  id: z.string().min(1),
  objectId: z.string().min(1),
  name: z.string().min(1),
  items: z.array(z.string()).min(1).max(3),
});

export type ItemDef = z.infer<typeof itemSchema>;
export type ContainerDef = z.infer<typeof containerSchema>;

export type WorldContent = {
  scenes: { objects: { id: string }[] }[];
  items: ItemDef[];
  containers: ContainerDef[];
};

// Reads the optional top-level `items` and `containers` keys of a content file. Throws on a malformed entry.
export function parseContainerContent(raw: unknown): { items: ItemDef[]; containers: ContainerDef[] } {
  const rec = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    items: z.array(itemSchema).parse(rec.items ?? []),
    containers: z.array(containerSchema).parse(rec.containers ?? []),
  };
}

// Throws when a container has an unknown object or item, or holds fewer than one or more than three items.
export function validateContainers(world: WorldContent): void {
  const itemIds = new Set(world.items.map((i) => i.id));
  const objectIds = new Set(world.scenes.flatMap((s) => s.objects.map((o) => o.id)));
  for (const c of world.containers) {
    if (c.items.length < 1 || c.items.length > 3) {
      throw new Error(`container ${c.id} must hold 1 to 3 items, has ${c.items.length}`);
    }
    if (!objectIds.has(c.objectId)) throw new Error(`container ${c.id} has unknown object: ${c.objectId}`);
    for (const id of c.items) {
      if (!itemIds.has(id)) throw new Error(`container ${c.id} has unknown item: ${id}`);
    }
  }
}
