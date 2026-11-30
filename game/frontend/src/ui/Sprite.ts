import { isAnimationAllowed, subscribe } from './motion';

export interface SpriteData {
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  fps: number;
}

export interface SpritePlayer {
  readonly frame: number;
  destroy(): void;
}

/** DOM-free frame stepper: loops frames at `fps`, rests on frame 0 when motion is reduced. */
export function createSpritePlayer(data: SpriteData, onFrame: (index: number) => void): SpritePlayer {
  let frame = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  let destroyed = false;

  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const play = () => {
    stop();
    if (data.frameCount <= 1 || data.fps <= 0) return;
    timer = setInterval(() => {
      frame = (frame + 1) % data.frameCount;
      onFrame(frame);
    }, 1000 / data.fps);
  };
  const apply = (allowed: boolean) => {
    if (destroyed) return;
    if (allowed) play();
    else {
      stop();
      if (frame !== 0) {
        frame = 0;
        onFrame(0);
      }
    }
  };

  const unsubscribe = subscribe(apply);
  apply(isAnimationAllowed());

  return {
    get frame() {
      return frame;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stop();
      unsubscribe();
    },
  };
}

export interface MountedSprite {
  element: HTMLElement;
  destroy(): void;
}

/** Mounts a sprite into `parent`. Frame data comes from the `<name>.json` next to the sheet. */
export function mountSprite(
  parent: HTMLElement,
  sheetUrl: string,
  data: SpriteData,
  scale = 1,
): MountedSprite {
  const element = document.createElement('div');
  element.className = 'sprite';
  element.style.setProperty('--sprite-w', `${data.frameWidth}px`);
  element.style.setProperty('--sprite-h', `${data.frameHeight}px`);
  element.style.setProperty('--sprite-scale', String(Math.max(1, Math.round(scale))));
  element.style.backgroundImage = `url("${sheetUrl}")`;
  element.style.backgroundSize = `${data.frameWidth * data.frameCount}px ${data.frameHeight}px`;
  const show = (i: number) => {
    element.style.backgroundPositionX = `${-i * data.frameWidth}px`;
  };
  show(0);
  parent.appendChild(element);
  const player = createSpritePlayer(data, show);
  return {
    element,
    destroy() {
      player.destroy();
      element.remove();
    },
  };
}
