// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDoorChoice } from './DoorChoice';
import { boysRoom } from '../room/rooms/boysRoom';

function make(unlocked: boolean) {
  const onLook = vi.fn();
  const onGo = vi.fn();
  const onLocked = vi.fn();
  const choice = createDoorChoice({ onLook, onGo, onLocked, isUnlocked: () => unlocked } as never);
  document.body.replaceChildren(choice.root);
  return { choice, onLook, onGo, onLocked };
}
const btn = (root: HTMLElement, a: string) => root.querySelector<HTMLButtonElement>(`button[data-action="${a}"]`);

beforeEach(() => document.body.replaceChildren());

describe('locked door (no key)', () => {
  it('shows one short locked line that hints at the table, and no GO OUTSIDE', () => {
    const { choice } = make(false);
    choice.open();
    const line = choice.root.querySelector<HTMLElement>('[data-locked-line]');
    expect(line).not.toBeNull();
    expect(line!.hidden).toBe(false);
    const text = line!.textContent!.trim();
    expect(text.length).toBeGreaterThan(0);
    expect(text.length).toBeLessThanOrEqual(80);
    expect(text.toLowerCase()).toContain('table');
    expect(text.toLowerCase()).toContain('locked');
    expect(btn(choice.root, 'go')).toBeNull();
  });

  it('offers no way outside, but can still be closed', () => {
    const { choice, onGo } = make(false);
    choice.open();
    expect(btn(choice.root, 'look')?.hidden ?? true).toBe(true);
    expect(onGo).not.toHaveBeenCalled();
    btn(choice.root, 'close')!.click();
    expect(choice.isOpen()).toBe(false);
  });

  it('reports each locked try to the journal hook', () => {
    const { choice, onLocked } = make(false);
    choice.open();
    expect(onLocked).toHaveBeenCalledTimes(1);
  });
});

describe('unlocked door (with key)', () => {
  it('offers LOOK OUTSIDE and GO OUTSIDE and no locked line', () => {
    const { choice, onLocked } = make(true);
    choice.open();
    expect(btn(choice.root, 'look')!.textContent!.trim().toUpperCase()).toBe('LOOK OUTSIDE');
    expect(btn(choice.root, 'go')!.textContent!.trim().toUpperCase()).toBe('GO OUTSIDE');
    const line = choice.root.querySelector<HTMLElement>('[data-locked-line]');
    expect(line === null || line.hidden).toBe(true);
    expect(onLocked).not.toHaveBeenCalled();
  });

  it('runs go once per click', () => {
    const { choice, onGo } = make(true);
    choice.open();
    btn(choice.root, 'go')!.click();
    expect(onGo).toHaveBeenCalledTimes(1);
  });
});

describe('door texts', () => {
  const door = boysRoom.objects.find((o) => o.id === 'door')!;
  it('no longer say there are no keys', () => {
    expect(door.inspect).not.toMatch(/no keys?/i);
    expect(door.search).not.toMatch(/no keys?/i);
  });
});
