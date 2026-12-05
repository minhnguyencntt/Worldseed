import neighbourTalkData from '../../public/art/garden/neighbour-talk.json';
import type { StateStore } from '../room/gameState';
import { askAboutRoad } from '../room/interactions';

// The neighbour's ask offer and answer, over the garden view. The offer is a button in the host; tapping it
// applies the ask rule and opens the answer: her portrait, her talk animation and the answer text, with a CLOSE
// button. While the answer is open its backdrop takes every pointer, mouse, touch and click, so taps do not reach
// the garden behind it.

const ASK_LABEL = 'ASK ABOUT THE LONG ROAD';
const CLOSE_LABEL = 'CLOSE';
const ART = `${import.meta.env.BASE_URL}art/garden/`;
const PORTRAIT_URL = `${ART}neighbour-portrait.png`;
const TALK_URL = `${ART}neighbour-talk.png`;
/** The talk sheet is drawn at 2x: each art pixel is two CSS pixels, so it stays crisp. */
const TALK_SCALE = 2;
const INPUT_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'] as const;

export interface NeighbourTalkOptions {
  store: StateStore;
  /** The garden view: the offer and the answer are mounted here. */
  host: HTMLElement;
  /** Called once each time the answer closes. */
  onClose?: () => void;
}

export interface NeighbourTalk {
  /** Shows the ASK ABOUT THE LONG ROAD button in the host. Offering again does not add a second button. */
  offer(): void;
  /** Removes the ask button. */
  withdraw(): void;
  /** Removes everything this mounted: the button and an open answer. */
  destroy(): void;
}

function style(el: HTMLElement, css: Partial<CSSStyleDeclaration>): void {
  Object.assign(el.style, css);
}

export function createNeighbourTalk(options: NeighbourTalkOptions): NeighbourTalk {
  const { store, host, onClose } = options;
  let askButton: HTMLButtonElement | null = null;
  let answer: HTMLElement | null = null;
  let talkTimer: ReturnType<typeof setInterval> | undefined;

  const withdraw = () => {
    askButton?.remove();
    askButton = null;
  };

  const stopTalk = () => {
    clearInterval(talkTimer);
    talkTimer = undefined;
  };

  const closeAnswer = (notify: boolean) => {
    if (!answer) return;
    stopTalk();
    answer.remove();
    answer = null;
    if (notify) onClose?.();
  };

  const buildTalkSprite = (): HTMLElement => {
    const { frameWidth, frameHeight, frameCount, fps } = neighbourTalkData;
    const width = frameWidth * TALK_SCALE;
    const talk = document.createElement('div');
    talk.setAttribute('data-neighbour-talk', '');
    talk.setAttribute('aria-hidden', 'true');
    style(talk, {
      flex: 'none',
      width: `${width}px`,
      height: `${frameHeight * TALK_SCALE}px`,
      backgroundImage: `url("${TALK_URL}")`,
      backgroundRepeat: 'no-repeat',
      backgroundSize: `${frameCount * width}px ${frameHeight * TALK_SCALE}px`,
      backgroundPosition: '0 0',
      imageRendering: 'pixelated',
    });
    // Under reduced motion she holds the first frame; otherwise the talk loops at the sheet's frame rate.
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduced && frameCount > 1) {
      let frame = 0;
      talkTimer = setInterval(() => {
        frame = (frame + 1) % frameCount;
        talk.style.backgroundPosition = `${-frame * width}px 0`;
      }, 1000 / fps);
    }
    return talk;
  };

  const openAnswer = () => {
    if (answer) return;
    const { text } = askAboutRoad(store);

    const backdrop = document.createElement('div');
    backdrop.setAttribute('data-neighbour-answer', '');
    style(backdrop, {
      position: 'absolute',
      inset: '0',
      zIndex: 'var(--z-L40)',
      display: 'flex',
      alignItems: 'flex-end',
      justifyContent: 'center',
      boxSizing: 'border-box',
      padding: 'var(--space-sm)',
      background: 'var(--color-navy-veil)',
    });
    // The backdrop owns every input while the answer is open: nothing reaches the garden behind it.
    for (const type of INPUT_EVENTS) {
      backdrop.addEventListener(type, (event) => event.stopPropagation());
    }

    const panel = document.createElement('div');
    panel.className = 'dialogue';
    style(panel, {
      flexDirection: 'column',
      alignItems: 'stretch',
      width: '100%',
      maxWidth: '36rem',
      maxHeight: '100%',
      minHeight: '0',
      cursor: 'default',
    });

    const header = document.createElement('div');
    style(header, { display: 'flex', gap: 'var(--space-md)', alignItems: 'flex-start', flex: 'none' });
    const portrait = document.createElement('img');
    portrait.className = 'dialogue__portrait';
    portrait.setAttribute('data-neighbour-portrait', '');
    portrait.src = PORTRAIT_URL;
    portrait.alt = 'The neighbour';
    portrait.draggable = false;
    header.append(portrait, buildTalkSprite());

    const body = document.createElement('p');
    body.className = 'dialogue__text';
    body.setAttribute('data-neighbour-answer-text', '');
    style(body, { flex: '1 1 auto', minHeight: '0', overflowY: 'auto' });
    body.textContent = text;

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'action-bar__button';
    close.setAttribute('data-neighbour-close', '');
    style(close, { alignSelf: 'flex-end', flex: 'none', minWidth: '44px', minHeight: '44px' });
    close.textContent = CLOSE_LABEL;
    close.addEventListener('click', () => closeAnswer(true));

    panel.append(header, body, close);
    backdrop.append(panel);
    host.append(backdrop);
    answer = backdrop;
  };

  return {
    offer() {
      if (askButton) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action-bar__button';
      button.setAttribute('data-neighbour-ask', '');
      style(button, {
        position: 'absolute',
        left: '50%',
        bottom: 'var(--space-sm)',
        transform: 'translateX(-50%)',
        zIndex: 'var(--z-L30)',
        minWidth: '44px',
        minHeight: '44px',
        maxWidth: 'calc(100% - 2 * var(--space-sm))',
        whiteSpace: 'normal',
        textAlign: 'center',
      });
      button.textContent = ASK_LABEL;
      button.addEventListener('click', () => {
        openAnswer();
      });
      host.append(button);
      askButton = button;
    },
    withdraw,
    destroy() {
      withdraw();
      closeAnswer(false);
    },
  };
}
