import './dialogue.css';
import { revealCount, skipCount, visibleText, isComplete } from './typewriter';
import type { StateStore } from '../room/gameState';

const PORTRAIT_URL = new URL('../art/boy-portrait.webp', import.meta.url).href;

export const BOY_LINES =
  'HELLO, TRAVELER! I FOUND A TINY SEED. THE SEED IS IN THE BACKPACK. WILL YOU HELP ME GROW A WORLD?';

export interface DialogueParts {
  root: HTMLElement;
  /** Replaces the whole panel text and shows it in full. */
  setText(next: string): void;
  destroy(): void;
}

/** Renders the dialogue panel and wires input. Typing logic lives in typewriter.ts. */
export function createDialogue(initial: string, store?: StateStore): DialogueParts {
  let text = initial;
  // Each line shown is saved through the store as the current dialogue line.
  const saveLine = (line: string) => store?.update((s) => {
    s.dialogueLine = line;
  });
  saveLine(text);
  const root = document.createElement('div');
  root.className = 'dialogue';
  root.setAttribute('data-dialogue', '');
  root.setAttribute('aria-label', 'Dialogue');
  root.setAttribute('aria-live', 'polite');
  // Design: the dialogue box is about a fifth of the screen (18-22%). Longer text scrolls inside
  // the text area. The floor of 7.5rem keeps room for a 64px portrait or 4 lines of 16px text.

  const portrait = document.createElement('img');
  portrait.className = 'dialogue__portrait';
  portrait.setAttribute('data-dialogue-portrait', '');
  portrait.src = PORTRAIT_URL;
  portrait.alt = '';
  portrait.draggable = false;

  const body = document.createElement('p');
  body.className = 'dialogue__text';
  body.setAttribute('data-dialogue-text', '');
  body.setAttribute('aria-label', text);

  root.append(portrait, body);

  const reduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = performance.now();
  let count = revealCount(text, 0, { reducedMotion: reduced });
  let raf = 0;
  // While typing, the newest line stays in view; once the text is complete the first line is
  // shown and the rest is reachable by scrolling, so the start of a line is never clipped.
  const followText = () => {
    body.scrollTop = isComplete(text, count) ? 0 : body.scrollHeight;
  };
  const render = () => {
    body.textContent = visibleText(text, count);
    followText();
  };

  const tick = () => {
    count = revealCount(text, performance.now() - start, { reducedMotion: reduced });
    render();
    raf = isComplete(text, count) ? 0 : requestAnimationFrame(tick);
  };

  /** Skips the typing once; returns true when it consumed the input. */
  const skip = (): boolean => {
    if (isComplete(text, count)) return false;
    cancelAnimationFrame(raf);
    raf = 0;
    count = skipCount(text);
    render();
    return true;
  };

  const onPointer = (e: Event) => {
    if (skip()) {
      e.preventDefault();
      e.stopPropagation();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Tab moves focus, and Enter/Space on a button activate it: show the whole text but leave the key alone.
    if (e.key === 'Tab' || (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' '))) {
      skip();
      return;
    }
    if (skip()) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  root.addEventListener('click', onPointer);
  document.addEventListener('keydown', onKey, true);

  render();
  if (!isComplete(text, count)) raf = requestAnimationFrame(tick);
  // The panel is attached and laid out after creation, so scroll again once it has a size.
  const settle = requestAnimationFrame(followText);
  const sizeObserver =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(followText)
      : null;
  sizeObserver?.observe(body);

  return {
    root,
    setText(next: string) {
      cancelAnimationFrame(raf);
      text = next;
      saveLine(text);
      body.setAttribute('aria-label', text);
      // Answers show in full at once so they are never half-typed when read.
      count = skipCount(text);
      raf = 0;
      render();
    },
    destroy() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(settle);
      sizeObserver?.disconnect();
      root.removeEventListener('click', onPointer);
      document.removeEventListener('keydown', onKey, true);
    },
  };
}
