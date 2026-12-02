// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openConfirmDialog } from './ConfirmDialog';

const QUESTION = 'START OVER? YOUR JOURNEY SO FAR WILL BE LOST.';

function button(label: string): HTMLButtonElement {
  const b = [...document.querySelectorAll('button')].find((el) => el.textContent?.trim() === label);
  if (!b) throw new Error(`no ${label} button`);
  return b as HTMLButtonElement;
}
const backdrop = () => document.querySelector<HTMLElement>('[data-confirm-dialog]')!;
const panel = () => document.querySelector<HTMLElement>('[data-confirm-panel]')!;

beforeEach(() => {
  document.body.replaceChildren();
});

describe('openConfirmDialog', () => {
  it('shows the question and both buttons as live text', () => {
    openConfirmDialog({ onConfirm: () => {} });
    expect(panel().textContent).toContain(QUESTION);
    expect(button('START OVER')).toBeTruthy();
    expect(button('CANCEL')).toBeTruthy();
  });

  it('closes on CANCEL without calling confirm', () => {
    const onConfirm = vi.fn();
    const d = openConfirmDialog({ onConfirm });
    button('CANCEL').click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.querySelector('[data-confirm-dialog]')).toBeNull();
    expect(document.body.contains(d.root)).toBe(false);
  });

  it('closes on Escape without calling confirm', () => {
    const onConfirm = vi.fn();
    openConfirmDialog({ onConfirm });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.querySelector('[data-confirm-dialog]')).toBeNull();
  });

  it('closes on a tap on the backdrop without calling confirm', () => {
    const onConfirm = vi.fn();
    openConfirmDialog({ onConfirm });
    backdrop().click();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.querySelector('[data-confirm-dialog]')).toBeNull();
  });

  it('stays open when the panel itself is tapped', () => {
    const onConfirm = vi.fn();
    openConfirmDialog({ onConfirm });
    panel().click();
    panel().querySelector('p, div, span')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.querySelector('[data-confirm-dialog]')).not.toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('calls confirm once on START OVER, even on repeated taps', () => {
    const onConfirm = vi.fn();
    openConfirmDialog({ onConfirm });
    const b = button('START OVER');
    b.click();
    b.click();
    b.click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('blocks pointer input to the game behind it', () => {
    const game = document.createElement('div');
    const onGameClick = vi.fn();
    game.addEventListener('click', onGameClick);
    document.body.appendChild(game);
    openConfirmDialog({ onConfirm: () => {} });
    const style = backdrop().style;
    expect(style.position).toBe('fixed');
    expect(style.pointerEvents).not.toBe('none');
    backdrop().click();
    expect(onGameClick).not.toHaveBeenCalled();
  });

  it('removes its listeners and DOM when closed', () => {
    const onConfirm = vi.fn();
    const d = openConfirmDialog({ onConfirm });
    d.close();
    d.close();
    expect(document.querySelector('[data-confirm-dialog]')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('gives both buttons a touch target of at least 44px', () => {
    openConfirmDialog({ onConfirm: () => {} });
    for (const l of ['START OVER', 'CANCEL']) {
      const b = button(l);
      const css = b.getAttribute('style') ?? '';
      expect(/44px|2\.75rem|--touch/.test(css) || Number(b.dataset.touchTarget) >= 44).toBe(true);
    }
  });
});
