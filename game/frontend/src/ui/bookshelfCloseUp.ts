import './bookshelfCloseUp.css';

/** The two things on the bookshelf the boy can look at closely. */
export type BookshelfChoice = 'crystal' | 'dragon';

/** The boy's line for each choice, shown in the close-up as live text. */
export const BOOKSHELF_LINES: Record<BookshelfChoice, string> = {
  crystal: 'IT CATCHES THE LIGHT. LIKE IT IS KEEPING A SECRET.',
  dragon: 'SUCH A TINY DRAGON. DID IT JUST BLINK AT ME?',
};

const PICTURE_NAMES: Record<BookshelfChoice, string> = {
  crystal: 'The crystal on the bookshelf, catching the light.',
  dragon: 'The tiny dragon figurine on the bookshelf, looking back.',
};

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Every input type that the game world listens to; the close-up stops all of them. */
const BLOCKED_INPUT = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'touchstart',
  'touchend',
  'click',
] as const;

export interface BookshelfCloseupOptions {
  /** Called once when BACK is tapped, after the close-up is hidden. */
  onBack?: () => void;
}

export interface BookshelfCloseup {
  /** The close-up section; hidden until show(). */
  root: HTMLElement;
  /** Shows one choice: its enlarged picture, the boy's line and BACK. Changes no saved state. */
  show(choice: BookshelfChoice): void;
  /** Hides the close-up. Does not call onBack. */
  hide(): void;
  /** The choice on show, or null while hidden. */
  shownChoice(): BookshelfChoice | null;
}

/**
 * Layer C close-up over the room, opened from the bookshelf's LOOK AT CRYSTAL / LOOK AT DRAGON.
 * The picture is the choice's sprite sheet, animated in CSS; under reduced motion it is marked
 * still and shows one frame. BACK hides the close-up and returns to the room.
 */
export function createBookshelfCloseup(options: BookshelfCloseupOptions = {}): BookshelfCloseup {
  let current: BookshelfChoice | null = null;

  const root = document.createElement('section');
  root.className = 'bookshelf-closeup';
  root.setAttribute('data-bookshelf-closeup', '');
  root.setAttribute('aria-label', 'Look closely at the bookshelf');
  root.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'bookshelf-closeup__panel';

  const picture = document.createElement('div');
  picture.className = 'bookshelf-closeup__picture';
  picture.setAttribute('data-closeup-picture', '');
  picture.setAttribute('role', 'img');

  const line = document.createElement('p');
  line.className = 'bookshelf-closeup__line';
  line.setAttribute('data-closeup-line', '');

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'bookshelf-closeup__back';
  back.setAttribute('data-action', 'bookshelf-back');
  back.setAttribute('aria-label', 'BACK TO THE ROOM');
  back.textContent = 'BACK';

  panel.append(picture, line, back);
  root.appendChild(panel);

  // The close-up owns all pointer and touch input while it is open: nothing reaches the room behind.
  for (const type of BLOCKED_INPUT) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }

  back.addEventListener('click', () => {
    if (root.hidden) return;
    close();
    options.onBack?.();
  });

  function close() {
    current = null;
    root.hidden = true;
  }

  return {
    root,
    show(choice) {
      current = choice;
      picture.className = `bookshelf-closeup__picture bookshelf-closeup__picture--${choice}`;
      picture.style.backgroundImage = `url("${import.meta.env.BASE_URL}art/closeup-${choice}.png")`;
      picture.setAttribute('aria-label', PICTURE_NAMES[choice]);
      line.textContent = BOOKSHELF_LINES[choice];
      const reduce = typeof window.matchMedia === 'function' && window.matchMedia(REDUCE_QUERY).matches;
      root.setAttribute('data-motion', reduce ? 'still' : 'animated');
      root.hidden = false;
      back.focus?.({ preventScroll: true });
    },
    hide() {
      close();
    },
    shownChoice: () => current,
  };
}
