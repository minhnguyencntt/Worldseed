// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoomLayout } from './RoomLayout';
import { createStartLayout } from './StartLayout';
import { createGardenLayout } from './GardenLayout';
import { createStateStore, loadState, type StorageLike } from '../room/gameState';
import { boysRoom } from '../room/rooms/boysRoom';

let data: Map<string, string>;
let storage: StorageLike;

beforeEach(() => {
  document.body.replaceChildren();
  data = new Map();
  storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  } as StorageLike;
});

const shown = (root: HTMLElement) =>
  (root.querySelector('[data-dialogue-text]')?.textContent ?? '').trim();
const savedLine = () => loadState(storage).dialogueLine;

const roomText = (store: ReturnType<typeof createStateStore>, dialogue: string) => ({
  title: 'ROOM',
  subtitle: 'SUB',
  dialogue,
  room: boysRoom,
  state: store.state,
  store,
});

describe('room layout saves dialogue', () => {
  it('saves the line shown at build time', () => {
    const store = createStateStore(storage);
    createRoomLayout(roomText(store, 'A FRESH ROOM LINE.'));
    expect(savedLine()).toBe('A FRESH ROOM LINE.');
  });

  it('saves a line said later through an object action', () => {
    const store = createStateStore(storage);
    const layout = createRoomLayout(roomText(store, 'FIRST.'));
    document.body.appendChild(layout.root);
    (layout.root.querySelector('button[data-action="inspect"]') as HTMLButtonElement | null)?.click();
    // Whatever line is on screen now is the saved line.
    expect(savedLine()).toBe(store.state.dialogueLine);
    expect(store.state.dialogueLine.length).toBeGreaterThan(0);
  });

  it('shows the saved line after a reload instead of the default line', () => {
    const store = createStateStore(storage);
    createRoomLayout(roomText(store, 'SAVED LINE ONE.'));
    const reloaded = createStateStore(storage);
    const layout = createRoomLayout(
      roomText(reloaded, reloaded.state.dialogueLine || 'DEFAULT LINE.'),
    );
    document.body.appendChild(layout.root);
    expect(shown(layout.root)).toContain('SAVED LINE ONE.');
    expect(shown(layout.root)).not.toContain('DEFAULT LINE.');
  });
});

describe('start layout saves dialogue', () => {
  it('saves the start line', () => {
    const store = createStateStore(storage);
    createStartLayout({
      title: 'T',
      tagline: 'G',
      dialogue: 'START LINE.',
      button: 'GO',
      heroAlt: 'hero',
      store,
    } as never);
    expect(savedLine()).toBe('START LINE.');
  });
});

describe('garden layout saves dialogue', () => {
  it('saves the garden line', () => {
    const store = createStateStore(storage);
    createGardenLayout({ dialogue: ['GARDEN', 'LINE.'], store } as never);
    expect(savedLine()).toBe('GARDEN LINE.');
  });

  it('shows the saved garden line after a reload', () => {
    const store = createStateStore(storage);
    createGardenLayout({ dialogue: ['GARDEN SAVED.'], store } as never);
    const reloaded = createStateStore(storage);
    const layout = createGardenLayout({
      dialogue: [reloaded.state.dialogueLine || 'DEFAULT.'],
      store: reloaded,
    } as never);
    document.body.appendChild(layout.root);
    expect(shown(layout.root)).toContain('GARDEN SAVED.');
  });
});
