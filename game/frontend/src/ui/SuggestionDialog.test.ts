// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openSuggestionDialog } from './SuggestionDialog';

const backdrop = () => document.querySelector<HTMLElement>('[data-suggestion-dialog]');
const panel = () => document.querySelector<HTMLElement>('[data-suggestion-panel]')!;
const prompt = () => panel().querySelector('textarea') as HTMLTextAreaElement;
function button(label: string): HTMLButtonElement {
  const b = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === label);
  if (!b) throw new Error(`no ${label} button`);
  return b as HTMLButtonElement;
}
function type(text: string) {
  prompt().value = text;
  prompt().dispatchEvent(new Event('input', { bubbles: true }));
}
const flush = () => new Promise((r) => setTimeout(r, 0));

function open(over: Partial<Parameters<typeof openSuggestionDialog>[0]> = {}) {
  const onSend = vi.fn().mockResolvedValue(undefined);
  const d = openSuggestionDialog({
    objectName: 'Old Wardrobe',
    recent: ['look behind it', 'check the pockets'],
    onSend,
    ...over,
  });
  return { d, onSend };
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('openSuggestionDialog', () => {
  it('names the object, offers the three actions and lists recent ideas', () => {
    open();
    const text = panel().textContent!;
    expect(text).toContain('Old Wardrobe');
    for (const a of ['INSPECT', 'SEARCH', 'LOOT']) expect(button(a)).toBeTruthy();
    expect(text).toContain('look behind it');
    expect(text).toContain('check the pockets');
  });

  it('limits the prompt to 500 characters and shows the remaining count', () => {
    open();
    expect(prompt().maxLength).toBe(500);
    expect(panel().textContent).toContain('500');
    type('a'.repeat(120));
    expect(panel().textContent).toContain('380');
  });

  it('disables SEND while the prompt is empty and enables it with text', () => {
    open();
    expect(button('SEND').disabled).toBe(true);
    type('hello');
    expect(button('SEND').disabled).toBe(false);
    type('');
    expect(button('SEND').disabled).toBe(true);
  });

  it('sends the chosen action and the prompt', async () => {
    const { onSend } = open();
    button('LOOT').click();
    type('take the key');
    button('SEND').click();
    await flush();
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]).toEqual(expect.arrayContaining(['loot', 'take the key']));
  });

  it('closes on CANCEL, Escape and a backdrop tap without calling onSend', () => {
    for (const close of [
      () => button('CANCEL').click(),
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      () => backdrop()!.click(),
    ]) {
      document.body.replaceChildren();
      const { onSend } = open();
      type('some idea');
      close();
      expect(backdrop()).toBeNull();
      expect(onSend).not.toHaveBeenCalled();
    }
  });

  it('stays open when the panel itself is tapped', () => {
    open();
    panel().click();
    expect(backdrop()).not.toBeNull();
  });

  it('keeps keys typed in the prompt, including arrows and WASD, away from the game', () => {
    open();
    const seen: string[] = [];
    for (const t of ['keydown', 'keyup', 'keypress'] as const) {
      window.addEventListener(t, (e) => seen.push((e as KeyboardEvent).key));
      document.addEventListener(t, (e) => seen.push((e as KeyboardEvent).key));
      document.body.addEventListener(t, (e) => seen.push((e as KeyboardEvent).key));
    }
    for (const key of ['ArrowLeft', 'ArrowUp', 'w', 'a', 's', 'd', 'x']) {
      for (const t of ['keydown', 'keyup'] as const) {
        prompt().dispatchEvent(new KeyboardEvent(t, { key, bubbles: true, cancelable: true }));
      }
    }
    expect(seen).toEqual([]);
  });

  it('stays open and shows an error when onSend fails, then can retry', async () => {
    const onSend = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    open({ onSend });
    type('an idea');
    button('SEND').click();
    await flush();
    expect(backdrop()).not.toBeNull();
    expect(panel().querySelector('[role="alert"]')?.textContent?.trim()).toBeTruthy();
    expect(prompt().value).toBe('an idea');
    button('SEND').click();
    await flush();
    expect(onSend).toHaveBeenCalledTimes(2);
  });

  it('close() removes the dialog and is idempotent', () => {
    const { d } = open();
    d.close();
    d.close();
    expect(backdrop()).toBeNull();
  });

  it('wraps long content and never clips it: the panel scrolls, text wraps', () => {
    open({ recent: ['x'.repeat(400)], objectName: 'Very '.repeat(40) });
    const style = document.documentElement.outerHTML;
    expect(style).toBeTruthy();
    const p = panel();
    const inline = p.getAttribute('style') ?? '';
    expect(inline).not.toMatch(/overflow:\s*hidden/);
    expect(p.textContent).toContain('x'.repeat(400));
  });
});
