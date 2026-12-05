// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStateStore, STORAGE_KEY, type StorageLike } from '../room/gameState';
import { ROAD_ANSWER } from '../room/interactions';
import { createNeighbourTalk, type NeighbourTalk } from './neighbourTalk';

// Contract these tests rely on (neighbourTalk.ts):
//  - createNeighbourTalk({ store, host, onClose? }) returns { offer(), withdraw(), destroy() }.
//  - offer() mounts one button labelled ASK ABOUT THE LONG ROAD inside host (data-neighbour-ask). Calling it
//    again does not add a second button. withdraw() removes the button; destroy() removes everything it mounted.
//  - Tapping the ask button calls askAboutRoad on the store: the answer dialogue opens (data-neighbour-answer)
//    and shows ROAD_ANSWER in full (data-neighbour-answer-text), with the neighbour's portrait
//    (data-neighbour-portrait, neighbour-portrait art) and her talk animation (data-neighbour-talk, neighbour-talk
//    sheet) in it.
//  - The answer dialogue has a CLOSE button (data-neighbour-close). Closing removes it, calls onClose once and
//    hands input back to the garden. Closing twice does nothing more.
//  - While the answer dialogue is open it owns pointer, mouse, touch and click input: none of them reach host.

const ASK_LABEL = 'ASK ABOUT THE LONG ROAD';
const CLOSE_LABEL = 'CLOSE';

const askButton = () => document.querySelector<HTMLButtonElement>('[data-neighbour-ask]');
const answer = () => document.querySelector<HTMLElement>('[data-neighbour-answer]');
const closeButton = () => document.querySelector<HTMLButtonElement>('[data-neighbour-close]');

function makeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

/** A started game in the garden, with a journal from before the neighbour. */
function startedStore(storage: StorageLike = makeStorage()) {
  const store = createStateStore(storage);
  store.update((s) => {
    s.started = true;
    s.screen = 'garden';
    s.journal = ['Woke up in my room.', 'Stepped outside'];
  });
  return store;
}

const countIn = (lines: string[], line: string) => lines.filter((l) => l === line).length;

let host: HTMLElement;
let talk: NeighbourTalk | undefined;

beforeEach(() => {
  document.body.replaceChildren();
  host = document.createElement('div');
  document.body.appendChild(host);
  talk = undefined;
});

describe('the ask offer', () => {
  it('shows one ASK ABOUT THE LONG ROAD button in the host when offered', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    talk.offer();
    const buttons = host.querySelectorAll('[data-neighbour-ask]');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].tagName).toBe('BUTTON');
    expect(buttons[0].textContent?.trim()).toBe(ASK_LABEL);
  });

  it('removes the button when withdrawn, and offers it again on the next offer', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    talk.withdraw();
    expect(askButton()).toBeNull();
    talk.offer();
    expect(host.querySelectorAll('[data-neighbour-ask]')).toHaveLength(1);
  });

  it('shows no button and no answer before it is offered', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    expect(askButton()).toBeNull();
    expect(answer()).toBeNull();
  });
});

describe('the neighbour answers', () => {
  it('opens the answer with the full road answer, her portrait and her talk animation', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    askButton()!.click();

    expect(answer()).not.toBeNull();
    const text = document.querySelector<HTMLElement>('[data-neighbour-answer-text]');
    expect(text?.textContent).toBe(ROAD_ANSWER);

    const portrait = document.querySelector<HTMLImageElement>('[data-neighbour-portrait]');
    expect(portrait).not.toBeNull();
    expect(portrait!.getAttribute('src') ?? '').toContain('neighbour-portrait');

    const talking = document.querySelector<HTMLElement>('[data-neighbour-talk]');
    expect(talking).not.toBeNull();
    expect(talking!.style.backgroundImage).toContain('neighbour-talk');
  });

  it('journals the answer once when asked, and the saved journal still holds it once after a reload', () => {
    const storage = makeStorage();
    const store = startedStore(storage);
    const before = store.state.journal.length;
    talk = createNeighbourTalk({ store, host });

    talk.offer();
    askButton()!.click();
    closeButton()!.click();
    talk.offer();
    askButton()!.click();
    expect(document.querySelector<HTMLElement>('[data-neighbour-answer-text]')?.textContent).toBe(ROAD_ANSWER);

    const reloaded = createStateStore(storage).state;
    expect(reloaded.askedAboutRoad).toBe(true);
    expect(reloaded.journal).toHaveLength(before + 1);
    expect(countIn(reloaded.journal, ROAD_ANSWER)).toBe(1);
    expect(storage.getItem(STORAGE_KEY)).toContain(ROAD_ANSWER);
  });

  it('still shows the answer when asked again after a reload, without journaling it twice', () => {
    const storage = makeStorage();
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 2,
        started: true,
        screen: 'garden',
        position: { x: 165, y: 105 },
        facing: 'down',
        doorUnlocked: true,
        dialogueLine: '',
        looted: [],
        lookedUnder: [],
        opened: [],
        inventory: [],
        purse: 0,
        journal: ['Woke up in my room.', 'Stepped outside', ROAD_ANSWER],
        patch: 'empty',
        pot: 'empty',
        backpackOpened: true,
        watered: false,
        askedAboutRoad: true,
      }),
    );
    const store = createStateStore(storage);
    talk = createNeighbourTalk({ store, host });
    talk.offer();
    askButton()!.click();

    expect(document.querySelector<HTMLElement>('[data-neighbour-answer-text]')?.textContent).toBe(ROAD_ANSWER);
    expect(countIn(createStateStore(storage).state.journal, ROAD_ANSWER)).toBe(1);
  });
});

describe('closing the answer', () => {
  it('closes on CLOSE, removes the dialogue and calls onClose once', () => {
    const onClose = vi.fn();
    talk = createNeighbourTalk({ store: startedStore(), host, onClose });
    talk.offer();
    askButton()!.click();

    expect(closeButton()?.textContent?.trim()).toBe(CLOSE_LABEL);
    closeButton()!.click();
    expect(answer()).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);

    closeButton()?.click();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('hands input back to the garden once closed', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    askButton()!.click();
    closeButton()!.click();

    const onHost = vi.fn();
    host.addEventListener('pointerdown', onHost);
    host.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(onHost).toHaveBeenCalledTimes(1);
  });

  it('removes everything it mounted on destroy', () => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    askButton()!.click();
    talk.destroy();
    talk = undefined;
    expect(host.querySelector('[data-neighbour-ask]')).toBeNull();
    expect(host.querySelector('[data-neighbour-answer]')).toBeNull();
    expect(document.querySelector('[data-neighbour-answer]')).toBeNull();
  });
});

describe('taps while the answer is open', () => {
  const INPUT_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'];

  it.each(INPUT_EVENTS)('a %s on the dialogue or its backdrop does not reach the garden behind it', (type) => {
    talk = createNeighbourTalk({ store: startedStore(), host });
    talk.offer();
    askButton()!.click();

    const onHost = vi.fn();
    for (const t of INPUT_EVENTS) host.addEventListener(t, onHost);

    const backdrop = answer()!;
    backdrop.dispatchEvent(new Event(type, { bubbles: true }));
    document.querySelector('[data-neighbour-answer-text]')!.dispatchEvent(new Event(type, { bubbles: true }));
    expect(onHost).not.toHaveBeenCalled();
  });
});
