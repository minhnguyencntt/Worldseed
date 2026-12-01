import Phaser from 'phaser';
import './ui/screen.css';
import { createStartLayout } from './ui/StartLayout';
import { BOY_LINES } from './ui/Dialogue';
import { START_EVENT, setStartButtonLoading } from './ui/StartButton';
import { boysRoom } from './room/rooms/boysRoom';
import { loadState } from './room/gameState';
import { createRoomLayout } from './ui/RoomLayout';
import { mountInventoryButton } from './ui/InventoryButton';
import { createOutsideView } from './ui/OutsideView';
import { GardenScene, GARDEN_STATE_KEY } from './scenes/GardenScene';
import { RoomScene, ROOM_HOOKS_KEY, GAME_STATE_KEY } from './scenes/RoomScene';

const FADE_MS = 400;

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }
}

const layout = createStartLayout({
  title: 'WORLDSEED',
  tagline: 'Plant a seed. Grow a world.',
  dialogue: BOY_LINES,
  button: 'Start adventure',
  heroAlt: 'A boy on a grassy cliff looks out over a giant tree, ruins and floating islands',
});
document.getElementById('game')!.replaceChildren(layout.root);

const game = new Phaser.Game({
  type: Phaser.CANVAS,
  parent: layout.sceneHost,
  pixelArt: true,
  transparent: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  scene: [BootScene],
});

// Start flow: the first activation fades the start screen out over the placeholder scene,
// later activations are ignored. The overlays are removed when the fade ends (or is cancelled).
const host = document.getElementById('game')!;
let starting = false;
window.addEventListener(START_EVENT, () => {
  if (starting) return;
  starting = true;
  setStartButtonLoading(layout.button, true);
  const roomState = loadState();
  const room = createRoomLayout({
    title: 'Journey Log',
    subtitle: 'Day 0 • The Departure',
    dialogue: BOY_LINES,
    room: boysRoom,
    state: roomState,
    onLookOutside: () => {
      room.doorChoice.close();
      createOutsideView({
        host,
        state: roomState,
        onBack: () => {},
        createWorld: (viewport, gardenState) => {
          const g = new Phaser.Game({
            type: Phaser.CANVAS,
            parent: viewport,
            pixelArt: true,
            transparent: true,
            scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
            scene: [GardenScene],
          });
          g.registry.set(GARDEN_STATE_KEY, gardenState);
          return { destroy: () => g.destroy(true) };
        },
      });
    },
    onGoOutside: () => {
      room.doorChoice.close();
      room.say('Deep breath. The road is waiting.');
    },
  });
  host.prepend(room.root);
  mountInventoryButton(host, { onOpen: () => room.inventory?.open() });
  // Expose the running games as window.Phaser.GAMES so e2e specs can read scene geometry.
  const debugWindow = window as unknown as { Phaser: { GAMES?: Phaser.Game[] } };
  debugWindow.Phaser ??= {};
  const debugGames = (debugWindow.Phaser.GAMES ??= []);
  // Game world layer: its own Phaser canvas inside the room viewport.
  const roomGame = new Phaser.Game({
    type: Phaser.CANVAS, // canvas renderer: pixel art needs no WebGL, and it avoids WebGL ReadPixels console warnings
    parent: room.viewport,
    pixelArt: true,
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [RoomScene],
  });
  debugGames.push(roomGame);
  // Readiness signal: set once a frame has rendered with scene objects on screen. Specs wait for
  // this instead of reading pixels back from the WebGL canvas (default drawing-buffer setting).
  const markReady = () => {
    const drawn = roomGame.scene.getScenes(true).some((s) => s.children.list.length > 0);
    if (!drawn) return;
    room.viewport.dataset.canvasReady = 'true';
    roomGame.events.off(Phaser.Core.Events.POST_RENDER, markReady);
  };
  roomGame.events.on(Phaser.Core.Events.POST_RENDER, markReady);
  roomGame.registry.set(GAME_STATE_KEY, roomState);
  roomGame.registry.set(ROOM_HOOKS_KEY, {
    onObjectReady: (id: string) => room.actions?.open(id),
    onDoorReady: () => room.doorChoice.open(),
    onLeaveObject: () => room.actions?.close(),
  });
  const root = layout.root;
  const finish = () => {
    root.remove();
    game.destroy(true);
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }
  root.style.position = 'relative';
  root.style.zIndex = 'var(--z-L30)';
  root.style.transition = `opacity ${FADE_MS}ms linear`;
  root.style.pointerEvents = 'none';
  void root.offsetWidth;
  root.style.opacity = '0';
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    finish();
  };
  const onRootOpacity = (e: TransitionEvent) => {
    if (e.target === root && e.propertyName === 'opacity') once();
  };
  root.addEventListener('transitionend', onRootOpacity);
  root.addEventListener('transitioncancel', onRootOpacity);
  setTimeout(once, FADE_MS + 200);
});
