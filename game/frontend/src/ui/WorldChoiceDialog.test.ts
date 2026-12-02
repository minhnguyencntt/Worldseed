// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorldChoiceDialog } from './WorldChoiceDialog';
import { touchTarget } from './tokens';

function make() {
  const onPick = vi.fn();
  const onCancel = vi.fn();
  const dialog = createWorldChoiceDialog({ onPick, onCancel });
  document.body.replaceChildren(dialog.root);
  return { dialog, onPick, onCancel };
}
const btn = (root: HTMLElement, a: string) => root.querySelector<HTMLButtonElement>(`button[data-action="${a}"]`)!;
const visible = (root: HTMLElement) => !root.hidden && root.isConnected;
const label = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim();

beforeEach(() => document.body.replaceChildren());

describe('createWorldChoiceDialog', () => {
  it('is hidden until opened, then shows THE HOME GARDEN, THE WINTER FESTIVAL and CANCEL', () => {
    const { dialog } = make();
    expect(dialog.isOpen()).toBe(false);
    expect(visible(dialog.root)).toBe(false);
    dialog.open();
    expect(dialog.isOpen()).toBe(true);
    expect(visible(dialog.root)).toBe(true);
    expect(label(btn(dialog.root, 'garden'))).toBe('THE HOME GARDEN');
    expect(label(btn(dialog.root, 'winter'))).toBe('THE WINTER FESTIVAL');
    expect(label(btn(dialog.root, 'cancel'))).toBe('CANCEL');
  });

  it('shows a small picture in each world button, the garden one and the winter one', () => {
    const { dialog } = make();
    dialog.open();
    const garden = btn(dialog.root, 'garden').querySelector<HTMLImageElement>('img[data-world-picture]');
    const winter = btn(dialog.root, 'winter').querySelector<HTMLImageElement>('img[data-world-picture]');
    expect(garden).not.toBeNull();
    expect(winter).not.toBeNull();
    expect(garden!.getAttribute('src')).toMatch(/world-choice-garden/);
    expect(winter!.getAttribute('src')).toMatch(/world-choice-winter/);
  });

  it('picks THE HOME GARDEN once per tap and reports the garden world', () => {
    const { dialog, onPick, onCancel } = make();
    dialog.open();
    btn(dialog.root, 'garden').click();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith('garden');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('picks THE WINTER FESTIVAL once per tap and reports the winter world', () => {
    const { dialog, onPick, onCancel } = make();
    dialog.open();
    btn(dialog.root, 'winter').click();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith('winter');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('closes itself once a world is picked, so the world opens over a closed dialog', () => {
    const { dialog } = make();
    dialog.open();
    btn(dialog.root, 'winter').click();
    expect(dialog.isOpen()).toBe(false);
    expect(visible(dialog.root)).toBe(false);
  });

  it('CANCEL hides the dialog and reports cancel without picking any world', () => {
    const { dialog, onPick, onCancel } = make();
    dialog.open();
    btn(dialog.root, 'cancel').click();
    expect(dialog.isOpen()).toBe(false);
    expect(visible(dialog.root)).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('Escape closes the dialog like CANCEL', () => {
    const { dialog, onPick, onCancel } = make();
    dialog.open();
    dialog.root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(dialog.isOpen()).toBe(false);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('a closed dialog never reports a pick or a cancel', () => {
    const { dialog, onPick, onCancel } = make();
    dialog.open();
    const garden = btn(dialog.root, 'garden');
    dialog.close();
    garden.click();
    expect(onPick).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('opening repeatedly never stacks duplicate dialogs or buttons', () => {
    const { dialog } = make();
    for (let i = 0; i < 5; i++) dialog.open();
    expect(document.querySelectorAll('[data-world-choice]')).toHaveLength(1);
    for (const a of ['garden', 'winter', 'cancel']) {
      expect(dialog.root.querySelectorAll(`button[data-action="${a}"]`)).toHaveLength(1);
    }
  });

  it('is a modal dialog in the dialogs layer that keeps taps away from the room beneath', () => {
    const { dialog } = make();
    expect(dialog.root.getAttribute('role')).toBe('dialog');
    expect(dialog.root.getAttribute('aria-modal')).toBe('true');
    expect(dialog.root.style.zIndex).toMatch(/--z-L40/);
    const outside = vi.fn();
    document.addEventListener('pointerdown', outside);
    dialog.open();
    dialog.root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    dialog.root.dispatchEvent(new Event('click', { bubbles: true }));
    document.removeEventListener('pointerdown', outside);
    expect(outside).not.toHaveBeenCalled();
  });

  it('has real buttons with touch targets at the shared token size', () => {
    const { dialog } = make();
    dialog.open();
    for (const a of ['garden', 'winter', 'cancel']) {
      const b = btn(dialog.root, a);
      expect(b.tagName).toBe('BUTTON');
      expect(b.type).toBe('button');
      expect(b.dataset.touchTarget).toBe(String(touchTarget));
    }
  });

  it('keeps the labels as live text, not baked into the pictures', () => {
    const { dialog } = make();
    dialog.open();
    for (const img of dialog.root.querySelectorAll('img')) {
      expect(label(img.parentElement as HTMLElement)).not.toBe('');
    }
  });

  it('removes itself on destroy and ignores later taps', () => {
    const { dialog, onPick } = make();
    dialog.open();
    const garden = btn(dialog.root, 'garden');
    dialog.destroy();
    expect(document.body.contains(dialog.root)).toBe(false);
    garden.click();
    dialog.open();
    expect(visible(dialog.root)).toBe(false);
    expect(onPick).not.toHaveBeenCalled();
  });
});
