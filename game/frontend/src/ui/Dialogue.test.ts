import { afterEach, describe, expect, it } from 'vitest';
import { createDialogue, type DialogueParts } from './Dialogue';

describe('dialogue panel accessible name', () => {
  let panel: DialogueParts | null = null;

  afterEach(() => {
    panel?.destroy();
    panel = null;
  });

  it('has aria-label Dialogue, aria-live polite and the set text as its text content', () => {
    panel = createDialogue('FIRST LINE');
    panel.setText('THE BOY SAYS SOMETHING NEW.');

    expect(panel.root.getAttribute('aria-label')).toBe('Dialogue');
    expect(panel.root.getAttribute('aria-live')).toBe('polite');
    expect(panel.root.textContent).toBe('THE BOY SAYS SOMETHING NEW.');
  });

  it('keeps the attributes and matches the text after the text changes again', () => {
    panel = createDialogue('A');
    panel.setText('ONE');
    panel.setText('TWO LINES\nOF TEXT');

    expect(panel.root.getAttribute('aria-label')).toBe('Dialogue');
    expect(panel.root.getAttribute('aria-live')).toBe('polite');
    expect(panel.root.textContent).toBe('TWO LINES\nOF TEXT');
  });
});
