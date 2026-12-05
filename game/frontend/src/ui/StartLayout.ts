import { createTitle } from './Title';
import { createDialogue } from './Dialogue';
import type { StateStore } from '../room/gameState';
import { createStartButton } from './StartButton';
import { createFrame } from './Frame';
import { createSpritePlayer, type SpriteData } from './Sprite';
import { isAnimationAllowed, subscribe } from './motion';
import './frame.css';
import './sprite.css';
import { getSceneSize } from './sceneScale';
import heroSceneUrl from '../art/hero-scene.webp';
import cornerOrnamentUrl from '../art/corner-ornament.webp';
import startBoyUrl from '../art/start-boy.png';
import startBoyJson from '../art/start-boy.json';
import treeLeavesUrl from '../art/tree-leaves.webp';
import treeLeavesJson from '../art/tree-leaves.json';
import cloudsUrl from '../art/clouds.webp';
import cloudsJson from '../art/clouds.json';

/** Intrinsic size of corner-ornament.webp (1× display size). */
const ORNAMENT_PX = 20;

export interface StartLayoutText {
  title: string;
  tagline: string;
  dialogue: string;
  button: string;
  heroAlt: string;
  /** Store that saves the dialogue line shown on the start screen. */
  store?: StateStore;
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

/** Leaf canopy overlay on the giant tree in the 320×180 hero art. */
const LEAVES_LEFT = 168;
const LEAVES_TOP = 2;

/** Drifting cloud band in the 320×180 hero sky (art pixels). */
const CLOUD_TOP = 4;
/** Seconds for one full left→right pass across the sky. */
const CLOUD_DRIFT_SECONDS = 48;

/** Builds the start screen shell: frame, four corner ornaments and the four regions. */
export function createStartLayout(text: StartLayoutText): StartLayout {
  const root = document.createElement('main');
  root.className = 'start';
  root.setAttribute('data-start-screen', '');

  const frame = document.createElement('div');
  frame.className = 'start__frame';

  for (const c of CORNERS) {
    const o = document.createElement('img');
    o.className = `start__ornament start__ornament--${c}`;
    o.setAttribute('data-ornament', c);
    o.setAttribute('aria-hidden', 'true');
    o.src = cornerOrnamentUrl;
    o.alt = '';
    o.width = ORNAMENT_PX;
    o.height = ORNAMENT_PX;
    o.decoding = 'async';
    o.draggable = false;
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
  // with generated sprite sheets aligned over the baked-in boy and tree canopy.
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
  // Clip world overlays (drifting clouds) to the scene art frame.
  stack.style.overflow = 'hidden';
  stack.appendChild(hero);

  const mountSheet = (
    data: SpriteData,
    sheetUrl: string,
    opts: {
      left: number;
      top: number;
      className: string;
      attr: string;
      parent?: HTMLElement;
    },
  ) => {
    const el = document.createElement('div');
    el.className = `sprite ${opts.className}`;
    el.setAttribute(opts.attr, '');
    el.setAttribute('data-frame', '0');
    el.setAttribute('aria-hidden', 'true');
    el.style.position = 'absolute';
    el.style.left = `${(opts.left / 320) * 100}%`;
    el.style.top = `${(opts.top / 180) * 100}%`;
    el.style.width = `${(data.frameWidth / 320) * 100}%`;
    el.style.height = `${(data.frameHeight / 180) * 100}%`;
    el.style.backgroundImage = `url("${sheetUrl}")`;
    el.style.backgroundRepeat = 'no-repeat';
    el.style.backgroundSize = `${data.frameCount * 100}% 100%`;
    el.style.backgroundPosition = '0 0';
    el.style.imageRendering = 'pixelated';
    el.style.pointerEvents = 'none';
    const showFrame = (i: number) => {
      // Percent offset is (container - image) * p, so frame i sits at i / (N - 1).
      const p = data.frameCount > 1 ? (i / (data.frameCount - 1)) * 100 : 0;
      el.style.backgroundPosition = `${p}% 0`;
      el.setAttribute('data-frame', String(i));
    };
    showFrame(0);
    const player = createSpritePlayer(data, showFrame);
    (opts.parent ?? stack).appendChild(el);
    return { el, player };
  };

  const cloudsData = cloudsJson as SpriteData;
  // Sky clip layer: keeps the drifting cloud sprite inside the hero art bounds.
  const sky = document.createElement('div');
  sky.className = 'start__sky';
  sky.setAttribute('data-sky', '');
  sky.setAttribute('aria-hidden', 'true');
  sky.style.position = 'absolute';
  sky.style.left = '0';
  sky.style.top = '0';
  sky.style.width = '100%';
  sky.style.height = '100%';
  sky.style.overflow = 'hidden';
  sky.style.pointerEvents = 'none';
  stack.appendChild(sky);

  const { el: cloudEl, player: cloudsPlayer } = mountSheet(cloudsData, cloudsUrl, {
    left: 0,
    top: CLOUD_TOP,
    className: 'start__clouds',
    attr: 'data-clouds',
    parent: sky,
  });

  // Slow horizontal drift across the sky; rests when reduced motion is preferred.
  const cloudTravel = 320 - cloudsData.frameWidth;
  let cloudProgress = 0;
  let cloudRaf = 0;
  let cloudLast = 0;
  const placeCloud = (progress: number) => {
    const x = ((progress % 1) * cloudTravel) / 320;
    cloudEl.style.left = `${x * 100}%`;
  };
  placeCloud(0);
  const stopCloudDrift = () => {
    if (cloudRaf) cancelAnimationFrame(cloudRaf);
    cloudRaf = 0;
    cloudLast = 0;
  };
  const tickCloud = (now: number) => {
    if (!cloudLast) cloudLast = now;
    const dt = Math.min(0.05, (now - cloudLast) / 1000);
    cloudLast = now;
    cloudProgress = (cloudProgress + dt / CLOUD_DRIFT_SECONDS) % 1;
    placeCloud(cloudProgress);
    cloudRaf = requestAnimationFrame(tickCloud);
  };
  const applyCloudMotion = (allowed: boolean) => {
    if (allowed) {
      if (!cloudRaf) {
        cloudLast = 0;
        cloudRaf = requestAnimationFrame(tickCloud);
      }
    } else {
      stopCloudDrift();
    }
  };
  const unsubCloudMotion = subscribe(applyCloudMotion);
  applyCloudMotion(isAnimationAllowed());

  const { player: idlePlayer } = mountSheet(startBoyJson as SpriteData, startBoyUrl, {
    left: BOY_LEFT,
    top: BOY_TOP,
    className: 'start__boy',
    attr: 'data-start-boy',
  });

  const { player: leavesPlayer } = mountSheet(treeLeavesJson as SpriteData, treeLeavesUrl, {
    left: LEAVES_LEFT,
    top: LEAVES_TOP,
    className: 'start__tree-leaves',
    attr: 'data-tree-leaves',
  });

  const heroFrame = createFrame(stack);
  heroFrame.classList.add('start__hero-frame');
  heroFrame.setAttribute('data-scene-frame', '');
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
  dialogue.appendChild(createDialogue(dialogueText, text.store).root);

  const buttonRegion = document.createElement('div');
  buttonRegion.className = 'start__button';
  buttonRegion.setAttribute('data-region', 'button');
  const button = createStartButton(text.button);
  buttonRegion.appendChild(button);

  panel.append(title, dialogue, buttonRegion);
  content.append(scene, panel);
  frame.appendChild(content);
  root.appendChild(frame);

  // Integer scaling: whole multiples of 320x180 when one fits, else a 16:9 fit (see sceneScale.ts).
  const snap = () => {
    const availW = scene.clientWidth;
    const availH = scene.clientHeight;
    if (!availW || !availH) return;
    // Chrome comes from computed padding + border, never from the (possibly shrunk) rendered art.
    const cs = getComputedStyle(heroFrame);
    const px = (v: string) => parseFloat(v) || 0;
    const chromeW =
      px(cs.paddingLeft) + px(cs.paddingRight) + px(cs.borderLeftWidth) + px(cs.borderRightWidth);
    const chromeH =
      px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.borderTopWidth) + px(cs.borderBottomWidth);
    const rw = availW - chromeW;
    const rh = availH - chromeH;
    let size = getSceneSize(rw, rh);
    // Whole multiples keep pixels crisp, but when one leaves the frame mostly empty
    // (e.g. 2x in a wide desktop region), fill the 16:9 fit instead; pixelated rendering stays on.
    const fitW = Math.floor(Math.min(rw, (rh * 16) / 9));
    if (fitW > 0 && size.width < fitW * 0.9) {
      size = { width: fitW, height: Math.floor((fitW * 9) / 16) };
    }
    if (size.width > 0) {
      hero.style.width = `${size.width}px`;
      hero.style.height = `${size.height}px`;
      stack.style.maxWidth = 'none';
    }
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(snap).observe(scene);
  window.addEventListener('resize', snap);
  window.addEventListener('orientationchange', snap);
  window.visualViewport?.addEventListener('resize', snap);
  requestAnimationFrame(snap);
  return {
    root,
    sceneHost,
    button,
    destroy: () => {
      window.removeEventListener('resize', snap);
      window.removeEventListener('orientationchange', snap);
      window.visualViewport?.removeEventListener('resize', snap);
      stopCloudDrift();
      unsubCloudMotion();
      cloudsPlayer.destroy();
      idlePlayer.destroy();
      leavesPlayer.destroy();
    },
  };
}
