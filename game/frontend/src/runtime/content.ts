import { parse } from 'yaml';
import type { ObjectDef, SceneDef, WorldDef } from '@game/state/types';
import { sceneSchema, type SceneSpec } from '@game/content/schema';
import manifestJson from '../../../public/assets/worlds/the-boys-room/manifest.json';
import { parseContainerContent, validateContainers } from '@game/content/containers';
import { parseManifest } from '@game/assets/manifest';

// Content is bundled at build time from game/src/content (three levels up from src/runtime).
const worldFiles = import.meta.glob('../../../src/content/worlds/the-boys-room/**/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function fileFor(suffix: string): string {
  const key = Object.keys(worldFiles).find((path) => path.endsWith(suffix));
  if (key === undefined) {
    throw new Error(`missing bundled content file: ${suffix}`);
  }
  return worldFiles[key];
}

function parseYaml<T>(suffix: string): T {
  return parse(fileFor(suffix)) as T;
}

const worldRaw = parseYaml<WorldDef>('the-boys-room/world.yaml');

export const world: WorldDef = {
  id: worldRaw.id,
  title: worldRaw.title,
  startScene: worldRaw.startScene,
  scenes: worldRaw.scenes,
  characters: worldRaw.characters,
  flags: worldRaw.flags,
};

// Bedroom YAML always places every object; narrow so importers need no optional guards.
type PositionedObject = ObjectDef & { position: { x: number; y: number } };
type BedroomScene = Omit<SceneDef, 'objects'> & { objects: PositionedObject[] };
type BedroomSceneSpec = SceneSpec & { characters: NonNullable<SceneSpec['characters']> };

const bedroomRaw = parseYaml<SceneDef>('scenes/bedroom.yaml');
for (const obj of bedroomRaw.objects) {
  if (obj.position === undefined) {
    throw new Error(`bedroom object ${obj.id} is missing position`);
  }
}
export const scene: BedroomScene = bedroomRaw as BedroomScene;

const bedroomSpec = sceneSchema.parse(parseYaml<unknown>('scenes/bedroom.yaml'));
if (bedroomSpec.characters === undefined || bedroomSpec.characters.length === 0) {
  throw new Error('bedroom scene is missing characters');
}
const containerContent = parseContainerContent(parseYaml<unknown>('scenes/bedroom.yaml'));
world.items = containerContent.items;
world.containers = containerContent.containers;
validateContainers({ scenes: [scene], items: containerContent.items, containers: containerContent.containers });

export const sceneSpec: BedroomSceneSpec = bedroomSpec as BedroomSceneSpec;

const parsedManifest = parseManifest(manifestJson);
if (!parsedManifest.ok) {
  throw new Error('invalid manifest: ' + JSON.stringify(parsedManifest.errors));
}
export const manifest = parsedManifest.data;
