import { createTitle } from './Title';
import { createDialogue } from './Dialogue';
import { createStartButton } from './StartButton';
import { createFrame } from './Frame';
import { createSpritePlayer, type SpriteData } from './Sprite';
import './frame.css';
import './sprite.css';
import heroSceneUrl from '../art/hero-scene.webp';
import boyIdleUrl from '../art/boy-idle.webp';
import boyIdleJson from '../art/boy-idle.json';

export interface StartLayoutText {
  title: string;
  tagline: string;
  dialogue: string;
  button: string;
  heroAlt: string;
}

export interface StartLayout {
  root: HTMLElement;
  sceneHost: HTMLElement;
  button: HTMLButtonElement;
  /** Stops the idle animation timer; call when the start screen is torn down. */
  destroy(): void;
}

const CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

/** Boy idle overlay position in the 320×180 hero art (feet on the cliff). */
const BOY_LEFT = 80;
const BOY_TOP = 72;

/** Builds the start screen shell: frame, four corner ornaments and the four regions. */
export function createStartLayout(text: StartLayoutText): StartLayout {
  const root = document.createElement('main');
  root.className = 'start';
  root.setAttribute('data-start-screen', '');

  const frame = document.createElement('div');
  frame.className = 'start__frame';

  for (const c of CORNERS) {
    const o = document.createElement('span');
    o.className = `start__ornament start__ornament--${c}`;
    o.setAttribute('data-ornament', c);
    o.setAttribute('aria-hidden', 'true');
    frame.appendChild(o);
  }

  const content = document.createElement('div');
  content.className = 'start__content';

  const scene = document.createElement('section');
  scene.className = 'start__scene';
  scene.setAttribute('data-region', 'scene');
  const sceneHost = document.createElement('div');
  sceneHost.className = 'start__scene-host';
  scene.appendChild(sceneHost);

  // Layer A (game world): the hero scene art inside the wooden frame,
  // with the generated boy-idle sheet aligned over the baked-in boy.
  const hero = document.createElement('img');
  hero.className = 'start__hero';
  hero.setAttribute('data-hero-scene', '');
  hero.src = heroSceneUrl;
  hero.alt = text.heroAlt;
  hero.width = 320;
  hero.height = 180;
  hero.decoding = 'async';

  const stack = document.createElement('div');
  stack.className = 'start__hero-stack';
  stack.style.position = 'relative';
  stack.style.display = 'block';
  stack.style.width = 'fit-content';
  stack.style.maxWidth = '100%';
  stack.appendChild(hero);

  const idleData = boyIdleJson as SpriteData;
  const boy = document.createElement('div');
  boy.className = 'sprite start__boy-idle';
  boy.setAttribute('data-boy-idle', '');
  boy.setAttribute('data-frame', '0');
  boy.setAttribute('aria-hidden', 'true');
  boy.style.position = 'absolute';
  boy.style.left = `${(BOY_LEFT / 320) * 100}%`;
  boy.style.top = `${(BOY_TOP / 180) * 100}%`;
  boy.style.width = `${(idleData.frameWidth / 320) * 100}%`;
  boy.style.height = `${(idleData.frameHeight / 180) * 100}%`;
  boy.style.backgroundImage = `url("${boyIdleUrl}")`;
  boy.style.backgroundRepeat = 'no-repeat';
  boy.style.backgroundSize = `${idleData.frameCount * 100}% 100%`;
  boy.style.backgroundPosition = '0 0';
  boy.style.imageRendering = 'pixelated';
  boy.style.pointerEvents = 'none';
  const showFrame = (i: number) => {
    // Percent offset is (container - image) * p, so frame i sits at i / (N - 1).
    const p = idleData.frameCount > 1 ? (i / (idleData.frameCount - 1)) * 100 : 0;
    boy.style.backgroundPosition = `${p}% 0`;
    boy.setAttribute('data-frame', String(i));
  };
  showFrame(0);
  const idlePlayer = createSpritePlayer(idleData, showFrame);
  stack.appendChild(boy);

  const heroFrame = createFrame(stack);
  heroFrame.classList.add('start__hero-frame');
  scene.appendChild(heroFrame);

  const panel = document.createElement('div');
  panel.className = 'start__panel';

  const title = document.createElement('header');
  title.className = 'start__title';
  title.setAttribute('data-region', 'title');
  title.appendChild(createTitle(text.title, text.tagline).root);

  const dialogue = document.createElement('section');
  dialogue.className = 'start__dialogue';
  dialogue.setAttribute('data-region', 'dialogue');
  const dialogueText = new URLSearchParams(location.search).get('dialogue') ?? text.dialogue;
  dialogue.appendChild(createDialogue(dialogueText).root);

  const buttonRegion = document.createElement('div');
  buttonRegion.className = 'start__button';
  buttonRegion.setAttribute('data-region', 'button');
  const button = createStartButton(text.button);
  buttonRegion.appendChild(button);

  panel.append(title, dialogue, buttonRegion);
  content.append(scene, panel);
  frame.appendChild(content);
  root.appendChild(frame);

  // Integer scaling: snap the art to a whole multiple of 320x180 when it fits at 1x or more;
  // below 1x (tiny regions) keep the CSS fractional fit.
  const snap = () => {
    const availW = scene.clientWidth;
    const availH = scene.clientHeight;
    if (!availW || !availH) return;
    const chromeW = heroFrame.offsetWidth - hero.offsetWidth;
    const chromeH = heroFrame.offsetHeight - hero.offsetHeight;
    const scale = Math.floor(Math.min((availW - chromeW) / 320, (availH - chromeH) / 180));
    hero.style.width = scale >= 1 ? `${320 * scale}px` : '';
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(snap).observe(scene);
  requestAnimationFrame(snap);
  return { root, sceneHost, button, destroy: () => idlePlayer.destroy() };
}
