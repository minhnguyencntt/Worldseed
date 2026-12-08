import Phaser from 'phaser';
import './ui/screen.css';
import { createStartLayout } from './ui/StartLayout';
import { BOY_LINES } from './ui/Dialogue';
import { START_EVENT, setStartButtonLoading } from './ui/StartButton';
import { boysRoom } from './room/rooms/boysRoom';
import { backpackMarkerShown, createStateStore, greenPathOpen, saveState } from './room/gameState';
import { gardenRoom } from './room/rooms/gardenRoom';
import { POT_PLACE, SOIL_PATCH_PLACE } from './room/items';
import { createGardenLayout } from './ui/GardenLayout';
import { createScreenManager, type ScreenContext, type ScreenHandle } from './ui/ScreenManager';
import { createRoomLayout } from './ui/RoomLayout';
import { createInventoryPane } from './ui/InventoryPane';
import { mountInventoryButton, type InventoryButton } from './ui/InventoryButton';
import { mountStartOverButton } from './ui/StartOverButton';
import { mountWhatNextButton, type WhatNextButton } from './ui/WhatNextButton';
import { openWindowView, type WindowView } from './ui/windowView';
import { openShellScreen, type ShellScreen } from './ui/shellScreen';
import { createBookshelfCloseup } from './ui/bookshelfCloseUp';
import { arrivalLine, enterVillage as recordVillageEntry, gardenGateTap, harvest, lookOutside, openWindow, plantSoilPatch, returnFromVillage, takeSeedBag, talkToRanger, useCarrotAtSnowman, water } from './room/interactions';
import { startDoorLook, type DoorLook } from './ui/doorLook';
import { openConfirmDialog } from './ui/ConfirmDialog';
import { openShopDialog, type ShopDialog } from './ui/ShopDialog';
import { openSuggestionDialog, type SuggestionDialog } from './ui/SuggestionDialog';
import { listRecentSuggestions, postSuggestion } from './ui/suggestionsClient';
import type { SuggestionScreen } from './ui/suggestionTarget';
import { LOOK_OUTSIDE_JOURNAL, LOOK_OUTSIDE_LINE, createOutsideView, type OutsideView, type OutsideWorldId } from './ui/OutsideView';
import { createWorldChoiceDialog, type WorldChoiceDialog } from './ui/WorldChoiceDialog';
import { createWinterLayout } from './ui/WinterLayout';
import { createForestLayout } from './ui/ForestLayout';
import { createVillageLayout, VILLAGE_ARRIVAL_LINES, type VillageLayout } from './ui/VillageLayout';
import { GardenScene, GARDEN_SCENE_KEY, GARDEN_STATE_KEY, GARDEN_HOOKS_KEY } from './scenes/GardenScene';
import { WinterScene, WINTER_HOOKS_KEY, WINTER_STATE_KEY } from './scenes/WinterScene';
import { ForestScene, FOREST_HOOKS_KEY, FOREST_STATE_KEY, type ForestHooks } from './scenes/ForestScene';
import { forestRoom } from './room/rooms/forestRoom';
import { VillageScene, VILLAGE_HOOKS_KEY, VILLAGE_PARCELS_KEY } from './scenes/VillageScene';
import { PARCEL_LIMIT, pickUpParcel } from './room/snowJob';
import { RoomScene, ROOM_HOOKS_KEY, ROOM_SCENE_KEY, GAME_STATE_KEY, type VisitorRequest } from './scenes/RoomScene';
import { createVisitGame } from './room/visitSession';
import { createVisitor } from './room/visitor';
import { createVisitorDiary, createWatchVisitorButton } from './ui/visitorDiary';
import { winterRoom } from './room/rooms/winterRoom';
import { villageRoom } from './room/rooms/villageRoom';
import { villageHint } from './room/villageHint';
import type { Point } from './room/types';
import { createNeighbourTalk } from './ui/neighbourTalk';

const FADE_MS = 400;

/** The boy's first spawn in the room: the door's position. */
const doorObject = boysRoom.objects.find((o) => o.id === 'door')!;
/** Room id the outside view stores its ideas under; distinct from the room's and the garden's. */
const OUTSIDE_ROOM_ID = 'outside-view';
/** The dialogue line after an idea is sent; a walk on in the garden replaces it with the idle line. */
const SAVED_IDEA_LINE = 'Your idea was saved.';
const ROOM_SPAWN: Point = { x: doorObject.position.x, y: doorObject.position.y };

/** Tears down the mounted game screens, panes and HUD; set while a game is mounted. */
let teardownGame: (() => void) | null = null;
/** The visit running now (WATCH A VISITOR), if any. STOP or close ends it and shows the player's game again. */
let activeVisit: { destroy(): void } | null = null;
/** The player's own elements hidden for the visit, with the hidden flag each had before. */
let hiddenForVisit: Array<[HTMLElement, boolean]> = [];
/** Pause between two visitor actions, so the diary and the boy can be followed. */
const VISIT_STEP_MS = 1500;

/** Creates a Phaser game in `parent` that shows one scene at pixel-art scale. */
function newGame(parent: HTMLElement, scene: typeof Phaser.Scene): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.CANVAS, // canvas renderer: pixel art needs no WebGL
    parent,
    pixelArt: true,
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [scene],
  });
}

/**
 * WATCH A VISITOR: hides the player's room, HUD and buttons, then runs a visit on a temporary
 * game in memory. The visit never writes the saved game and never calls the suggestions service.
 */
function startVisit(): void {
  if (activeVisit) return;
  // The room's viewport rectangle is read before the room is hidden: the visit's canvas takes its place.
  const roomViewport = host.querySelector<HTMLElement>('[data-room-screen] [data-room-viewport]');
  const roomBox = screenBox(roomViewport ?? host);
  hiddenForVisit = [];
  for (const el of host.children) {
    if (!(el instanceof HTMLElement)) continue;
    hiddenForVisit.push([el, el.hidden]);
    el.hidden = true;
  }
  activeVisit = mountVisit(roomBox);
}

/** A box on screen, in CSS pixels from the viewport's top-left corner. */
interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function screenBox(el: Element): ScreenBox {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** Puts a fixed-position element exactly on `box`. */
function placeBox(el: HTMLElement, box: ScreenBox): void {
  el.style.left = `${box.left}px`;
  el.style.top = `${box.top}px`;
  el.style.width = `${box.width}px`;
  el.style.height = `${box.height}px`;
  el.style.right = 'auto';
  el.style.bottom = 'auto';
}

/**
 * Where the diary panel goes. On short landscape phones the room keeps its place on the right, so the
 * diary is the column left of it. Elsewhere the diary takes the room's rectangle, below the HUD row and
 * the signboard, so neither is covered.
 */
function diaryBox(roomBox: ScreenBox): ScreenBox {
  const shortLandscape = window.matchMedia?.('(orientation: landscape) and (max-height: 500px)').matches ?? false;
  if (shortLandscape) return { left: 0, top: 0, width: roomBox.left, height: window.innerHeight };
  // Portrait: the strip under the room, same width, so the room and the boy stay in view.
  const top = roomBox.top + roomBox.height + DIARY_GAP_PX;
  return { left: roomBox.left, top, width: roomBox.width, height: Math.max(0, window.innerHeight - top - DIARY_GAP_PX) };
}

/** Space between the visit's room and the diary panel under it. */
const DIARY_GAP_PX = 8;

/**
 * STOP or close: drops the visit's panels, timers and game, and shows the player's elements again
 * exactly as they were. Nothing is rebuilt or saved, so the saved game stays as it was.
 */
function endVisit(): void {
  const visit = activeVisit;
  if (!visit) return;
  activeVisit = null;
  visit.destroy();
  for (const [el, wasHidden] of hiddenForVisit) el.hidden = wasHidden;
  hiddenForVisit = [];
  // The room's Phaser canvas was hidden: a resize lets it measure itself again.
  window.dispatchEvent(new Event('resize'));
}

/** Mounts the visit: the boy walks the room on the visit game while the diary logs each attempt. */
function mountVisit(roomBox: ScreenBox): { destroy(): void } {
  const visitStore = createVisitGame();
  const visitor = createVisitor(boysRoom, visitStore);
  const viewport = document.createElement('div');
  host.appendChild(viewport);
  viewport.className = 'visit-room';
  viewport.setAttribute('data-visit-room', '');
  // The visit's canvas fills the room's own rectangle, so the room keeps its size and place.
  placeBox(viewport, roomBox);
  const game = newGame(viewport, RoomScene);
  game.registry.set(GAME_STATE_KEY, visitStore.state);
  game.registry.set(ROOM_HOOKS_KEY, {});
  const roomScene = () => game.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined;

  const diary = createVisitorDiary({ onStop: endVisit, onClose: endVisit });
  host.appendChild(diary.root);
  placeBox(diary.root, diaryBox(roomBox));
  // The diary sits beside or under the room, never on the HUD row, so it needs no HUD padding here.
  diary.root.style.paddingTop = 'var(--space-sm)';
  diary.show();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: VisitorRequest | null = null;
  const next = () => {
    if (visitor.finished) diary.finish();
    else timer = setTimeout(step, VISIT_STEP_MS);
  };
  // One visitor action: the visit game takes it at once, the boy walks to the object, then the attempt is logged.
  const step = () => {
    timer = undefined;
    request = null;
    const entry = visitor.step();
    if (!entry) {
      diary.finish();
      return;
    }
    let logged = false;
    const log = () => {
      if (logged) return;
      logged = true;
      diary.append(entry);
    };
    const scene = roomScene();
    if (!scene) {
      log();
      next();
      return;
    }
    scene.setVisitorMode(true);
    request = scene.requestObjectAction(entry.objectId, {
      act: () => {
        log();
        return entry.result;
      },
      report: () => {
        log();
        request = null;
        next();
      },
    });
  };
  timer = setTimeout(step, VISIT_STEP_MS);

  return {
    destroy() {
      clearTimeout(timer);
      timer = undefined;
      request?.cancel();
      request = null;
      diary.root.remove();
      game.destroy(true);
      viewport.remove();
    },
  };
}

class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }
}

const host = document.getElementById('game')!;

// Every change to the game goes through this store, which saves it. A saved started game
// resumes directly on its saved screen; a missing, old or broken save shows the start screen.
const store = createStateStore();
if (store.state.started) {
  mountGame();
} else {
  showStartScreen();
}

/** Start screen: the first START press fades it out over the placeholder scene and starts the game. */
function showStartScreen(): void {
  const layout = createStartLayout({
    title: 'WORLDSEED',
    tagline: 'Plant a seed. Grow a world.',
    dialogue: BOY_LINES,
    button: 'Start adventure',
    heroAlt: 'A boy on a grassy cliff looks out over a giant tree, ruins and floating islands',
    store,
  });
  host.replaceChildren(layout.root);

  const game = new Phaser.Game({
    type: Phaser.CANVAS,
    parent: layout.sceneHost,
    pixelArt: true,
    transparent: true,
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    scene: [BootScene],
  });

  // The overlays are removed when the fade ends (or is cancelled); later activations are ignored.
  let starting = false;
  window.addEventListener(START_EVENT, () => {
    if (starting) return;
    starting = true;
    setStartButtonLoading(layout.button, true);
    store.update((s) => {
      s.started = true;
      s.screen = 'room';
      s.position = { ...ROOM_SPAWN };
    });
    mountGame();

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
}

/**
 * START OVER confirmed: tears down the screens and HUD first (their teardown may save the old
 * state), then deletes the save and shows the start screen with an empty game.
 */
function resetGame(): void {
  teardownGame?.();
  teardownGame = null;
  store.reset();
  showStartScreen();
}

/** Mounts the game screens (room or garden) at the saved screen and position, and the HUD. */
function mountGame(): void {
  const roomState = store.state;
  let outsideView: OutsideView | null = null;
  // The home garden's LOOK OUTSIDE (door, then rain or sun), while it is open.
  let doorLookView: DoorLook | null = null;
  let hudPane: ReturnType<typeof createInventoryPane> | null = null;
  // The home garden's game while it is mounted; the shared backpack pane plants through its scene.
  let activeGardenGame: ReturnType<typeof newGame> | null = null;
  // Opens the outside view of a world over the mounted room; set by mountRoom. Used by LOOK OUTSIDE and on reload.
  let openOutside: ((world: OutsideWorldId) => void) | null = null as ((world: OutsideWorldId) => void) | null;
  // The bag button, once mounted. The Backpack marker follows the state: call syncBackpackMarker after any change to it.
  let inventoryButton: InventoryButton | undefined;
  const syncBackpackMarker = (): void => inventoryButton?.setMarker(backpackMarkerShown(roomState));
  // A saved outside view reopens on load, over the room, once the room is mounted.
  const reopenOutside = roomState.screen === 'outside';
  // Dialogue line saved before the reload; the first screen mounted shows it instead of its default.
  let savedLine = roomState.dialogueLine;
  const takeSavedLine = (fallback: string): string => {
    const line = savedLine || fallback;
    savedLine = '';
    return line;
  };

  // Expose the running games as window.Phaser.GAMES so e2e specs can read scene geometry.
  const debugWindow = window as unknown as { Phaser: { GAMES?: Phaser.Game[] } };
  debugWindow.Phaser ??= {};
  const debugGames = (debugWindow.Phaser.GAMES ??= []);
  let activeRoom: ReturnType<typeof createRoomLayout> | null = null;
  let activeGarden: ReturnType<typeof createGardenLayout> | null = null;
  // The idea dialog opened by the shell WHAT NEXT? button; closed when the game is torn down.
  let suggestion: SuggestionDialog | null = null;
  let whatNextButtonRef: WhatNextButton | null = null;
  // The open-window view over the room, while it is open. Closed on BACK, scene change and START OVER.
  let windowView: WindowView | null = null;
  const closeWindowView = (): void => {
    windowView?.close();
    windowView = null;
  };
  // The Game Shell close-up over the room, from LOOK AT SCREEN on the table. Closed on BACK, scene change and START OVER.
  let shellScreenView: ShellScreen | null = null;
  const closeShellScreen = (): void => {
    shellScreenView?.close();
    shellScreenView = null;
  };
  let mountedAlive = true;
  // The winter screen mounted now, for WHAT NEXT? and its dialogue.
  let activeWinter: ReturnType<typeof createWinterLayout> | null = null;
  // Which door choice opened the world choice: LOOK OUTSIDE shows the view, GO OUTSIDE walks out.
  let worldChoiceFor: 'look' | 'go' = 'look';
  // Modal over the room: one tap on a world opens it, CANCEL keeps the room.
  const worldChoice: WorldChoiceDialog = createWorldChoiceDialog({
    onPick: (world) => {
      const worldId = world === 'winter' ? winterRoom.id : boysRoom.id;
      if (worldChoiceFor === 'look') {
        store.update((s) => {
          s.world = worldId;
        });
        openOutside?.(world);
        return;
      }
      store.update((s) => {
        s.world = worldId;
        if (!s.doorUnlocked) {
          s.doorUnlocked = true;
          s.journal.push('Unlocked the door');
        }
        if (!s.journal.includes('Stepped outside')) s.journal.push('Stepped outside');
      });
      // Both worlds are walked on the garden screen; the saved world decides which one mounts.
      manager.show('garden');
    },
    onCancel: () => {},
  });
  host.appendChild(worldChoice.root);

  const mountRoom = (ctx: ScreenContext): ScreenHandle => {
    // The bookshelf close-up over the room (LOOK AT CRYSTAL / LOOK AT DRAGON). BACK returns to the room; changes no saved state.
    const bookshelfView = createBookshelfCloseup({
      onBack: () => {
        (roomGame.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined)?.setInputBlocked(false);
      },
    });
    const room = createRoomLayout({
      title: 'Journey Log',
      subtitle: 'Day 0 • The Departure',
      dialogue: takeSavedLine(BOY_LINES),
      room: boysRoom,
      state: roomState,
      store,
      onLookCloseup: (choice) => {
        bookshelfView.show(choice);
        (roomGame.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined)?.setInputBlocked(true);
      },
      // WATER on the flower pot: the watering rule saves the state (and journals the first watering) at once.
      onWater: () => {
        let line = '';
        store.update((s) => {
          line = water(s, 'pot').text;
        });
        return line;
      },
      // Backpack USE in the room: the seed fits the flower pot while the pot is empty; the boy walks to it.
      inventoryPlace: () => (roomState.pot === 'empty' ? POT_PLACE : ''),
      onInventoryUse: (itemId) => {
        if (itemId !== 'seed') return;
        (roomGame.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined)?.useSeedAtPot();
      },
      onLookOutside: () => {
        room.doorChoice.close();
        worldChoiceFor = 'look';
        worldChoice.open();
      },
      // The door is unlocked once the boy has the old key from the table; the first way out saves it.
      isDoorUnlocked: () =>
        roomState.doorUnlocked || roomState.inventory.some((i) => i.id === 'old-key'),
      onDoorLockedTry: () => {
        store.update((s) => {
          s.journal.push('Tried the locked door');
        });
      },
      onGoOutside: () => {
        room.doorChoice.close();
        worldChoiceFor = 'go';
        worldChoice.open();
      },
      // OPEN on the window: the line comes from game logic (journaled once); the view covers the room until BACK.
      onOpenWindow: (object) => {
        closeWindowView();
        const line = openWindow(boysRoom, store, object.id).text;
        const roomScene = () => roomGame.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined;
        windowView = openWindowView({
          line,
          onBack: () => {
            windowView = null;
            roomScene()?.setInputBlocked(false);
          },
        });
        roomScene()?.setInputBlocked(true);
      },
      // LOOK AT SCREEN on the table: the Game Shell close-up covers the room until BACK. Changes no saved state.
      onLookAtScreen: () => {
        closeShellScreen();
        const roomScene = () => roomGame.scene.getScene(ROOM_SCENE_KEY) as RoomScene | undefined;
        shellScreenView = openShellScreen({
          onBack: () => {
            shellScreenView = null;
            roomScene()?.setInputBlocked(false);
          },
        });
        roomScene()?.setInputBlocked(true);
      },
    });
    activeRoom = room;
    room.root.appendChild(bookshelfView.root);
    // WATCH A VISITOR: one button, mounted with the room and removed when the room goes.
    const watchButton = createWatchVisitorButton({ onWatch: startVisit });
    host.appendChild(watchButton.root);
    const openOutsideView = (world: OutsideWorldId) => {
      // A double tap starts one look: the weather turn is taken only by the look that opens.
      if (outsideView || doorLookView) return;
      // Journal entry goes through the store so it is saved at once.
      store.update((s) => {
        if (!s.journal.includes(LOOK_OUTSIDE_JOURNAL)) s.journal.push(LOOK_OUTSIDE_JOURNAL);
      });
      if (world === 'garden') {
        // The home garden: the door opens, then the rain or sun view of this look. BACK returns to the room.
        const look = lookOutside(store, 'garden');
        doorLookView = startDoorLook({
          host,
          look: {
            weather: look.weather ?? 'sun',
            lines: look.lines.length > 0 ? look.lines : [LOOK_OUTSIDE_LINE],
            hint: look.hint,
          },
          onBack: () => {
            doorLookView = null;
            // BACK returns to the room and saves the room as the screen.
            store.update((s) => {
              s.screen = 'room';
            });
          },
        });
        return;
      }
      // createOutsideView saves the outside screen on open and the room on BACK.
      outsideView = createOutsideView({
        host,
        state: roomState,
        world,
        // The room was hidden (0x0) while the garden was open: re-measure the canvas.
        onBack: () => {
          const remeasure = () => {
            const r = room.viewport.getBoundingClientRect();
            // Phaser may keep the 0x0 it measured while hidden: set the size explicitly, then refresh.
            if (r.width > 0 && r.height > 0) roomGame.scale.resize(r.width, r.height);
            roomGame.scale.refresh();
          };
          remeasure();
          requestAnimationFrame(remeasure);
        },
        createWorld: (viewport, outsideState) => {
          const w = newGame(viewport, WinterScene);
          w.registry.set(WINTER_STATE_KEY, outsideState);
          return { destroy: () => w.destroy(true) };
        },
      });
    };
    openOutside = openOutsideView;
    const roomGame = newGame(room.viewport, RoomScene);
    debugGames.push(roomGame);
    // Readiness signal: set once a frame has rendered with scene objects on screen.
    const markReady = () => {
      const drawn = roomGame.scene.getScenes(true).some((sc) => sc.children.list.length > 0);
      if (!drawn) return;
      room.viewport.dataset.canvasReady = 'true';
      roomGame.events.off(Phaser.Core.Events.POST_RENDER, markReady);
    };
    roomGame.events.on(Phaser.Core.Events.POST_RENDER, markReady);
    roomGame.registry.set(GAME_STATE_KEY, roomState);
    // The id of the newest tap in this room: an arrival or leave from any other (older) tap is ignored.
    let newestTap = 0;
    roomGame.registry.set(ROOM_HOOKS_KEY, {
      // The boy reached the object: its action menu opens and its line replaces the dialogue (read only).
      onObjectReady: (id: string, tapId: number) => {
        if (tapId !== newestTap) return;
        room.actions?.open(id);
        room.say(arrivalLine(boysRoom, store, id));
      },
      onDoorReady: (tapId: number) => {
        if (tapId !== newestTap) return;
        room.doorChoice.open();
      },
      // A new tap starts: the old object's menu and line go before the walk ends.
      onLeaveObject: (tapId: number) => {
        if (tapId < newestTap) return;
        newestTap = tapId;
        room.actions?.close();
        room.say('');
      },
    });
    return {
      root: room.root,
      refresh: () => roomGame.scale.refresh(),
      destroy: () => {
        if (activeRoom === room) activeRoom = null;
        closeWindowView();
        closeShellScreen();
        bookshelfView.hide();
        watchButton.destroy();
        const i = debugGames.indexOf(roomGame);
        if (i >= 0) debugGames.splice(i, 1);
        roomGame.destroy(true);
        room.destroy();
      },
    };
  };

  const HEN_LINE = 'COCK-A-DOODLE-DOO!';
  /** The boy's line at the gate once the green path is open (the map and the directions are both in hand). */
  const GREEN_PATH_LINE = "I have the map, let's go.";
  const WENT_BACK_IN_JOURNAL = 'Went back inside';
  /**
   * The gate's choice over the garden, shown once the green path is open: GREEN FOREST is the primary
   * button, VILLAGE the secondary one. Both are 44px touch targets; the panel owns every pointer event.
   */
  const createGateChoice = (options: { onForest: () => void; onVillage: () => void }) => {
    const root = document.createElement('div');
    root.className = 'door-choice';
    root.setAttribute('data-gate-choice', '');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Garden gate');
    root.style.zIndex = 'var(--z-L40)';
    root.hidden = true;
    const panel = document.createElement('div');
    panel.className = 'door-choice__panel';
    const make = (cls: string, text: string, onClick: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `door-choice__button ${cls}`;
      b.dataset.touchTarget = '44';
      b.textContent = text;
      b.addEventListener('click', onClick);
      return b;
    };
    panel.append(
      make('door-choice__button--primary', 'GREEN FOREST', () => options.onForest()),
      make('door-choice__button--secondary', 'VILLAGE', () => options.onVillage()),
    );
    root.append(panel);
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'click']) {
      root.addEventListener(type, (e) => e.stopPropagation());
    }
    return {
      root,
      open: () => {
        root.hidden = false;
      },
      destroy: () => root.remove(),
    };
  };
  const GARDEN_IDLE_LINE = 'THE GARDEN IS FULL OF WARM SUNSHINE! MY GAME SHELL IS GLOWING... WHICH WAY SHOULD WE GO FROM HERE?';
  const mountGarden = (ctx: ScreenContext): ScreenHandle => {
    const garden = createGardenLayout({
      dialogue: [takeSavedLine(GARDEN_IDLE_LINE)],
      store,
    });
    activeGarden = garden;
    // The green path's choice: Green Forest or the village. Hidden until the gate is tapped with the path open.
    const gateChoice = createGateChoice({
      onForest: () => manager.show('forest'),
      onVillage: () => {
        gardenGateTap(store);
        enterVillage();
      },
    });
    garden.root.append(gateChoice.root);
    // The ask offer and the neighbour's answer lay over the garden view, above the scene.
    const talk = createNeighbourTalk({ store, host: garden.viewport.parentElement! });
    const gardenGame = newGame(garden.viewport, GardenScene);
    activeGardenGame = gardenGame;
    debugGames.push(gardenGame);
    gardenGame.registry.set(GARDEN_STATE_KEY, roomState);
    gardenGame.registry.set(GARDEN_HOOKS_KEY, {
      onNeighbourTap: () => talk.offer(),
      onNeighbourLeave: () => talk.withdraw(),
      onDoorTap: () => {
        // Journal entry goes through the store so it is saved at once.
        store.update((s) => {
          s.journal.push(WENT_BACK_IN_JOURNAL);
        });
        ctx.goTo('room');
      },
      // With the map and the directions in hand, the gate says its line and offers Green Forest or the village.
      // Otherwise the gate takes the boy into the village with no line; the origin (the home garden) is recorded.
      onGateTap: () => {
        if (greenPathOpen(store.state)) {
          garden.say(GREEN_PATH_LINE);
          // The gate's name label was shown by the tap that walked the boy here: the choice takes its place.
          garden.root.querySelectorAll<HTMLElement>('[data-exit-label]').forEach((el) => {
            el.hidden = true;
          });
          gateChoice.open();
          return;
        }
        gardenGateTap(store);
        enterVillage();
      },
      onHenTap: () => garden.say(HEN_LINE),
      onSay: (line: string) => garden.say(line),
      // A walk with no line of its own: the saved-idea confirmation gives way to the idle line; other dialogue stays.
      onWalkOn: () => {
        if (garden.current() === SAVED_IDEA_LINE) garden.say(GARDEN_IDLE_LINE);
      },
      // Plants the empty patch with the held seed, or with the forest seed bag: the planting rule writes the journal entry, saved at once.
      onPlant: () => {
        const used = plantSoilPatch(store);
        syncBackpackMarker();
        return used;
      },
      // Waters the sprout: the watering rule saves the state (and journals the first watering) at once.
      onWater: () => {
        let text = '';
        store.update((s) => {
          text = water(s).text;
        });
        return text;
      },
      // The boy walked to the watered patch: the harvest rule saves the state and the carrot at once, and his line is shown.
      onHarvest: () => {
        let line = '';
        store.update((s) => {
          line = harvest(s).text;
        });
        garden.say(line);
      },
    });
    // Existing persistence path: save the boy's position on the garden whenever it changes.
    // Starts from the current key so the first tick does not re-write the state it was mounted with.
    let last = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
    const timer = setInterval(() => {
      const key = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
      if (key === last) return;
      last = key;
      saveState(roomState);
    }, 300);
    return {
      root: garden.root,
      refresh: () => gardenGame.scale.refresh(),
      destroy: () => {
        clearInterval(timer);
        talk.destroy();
        gateChoice.destroy();
        if (activeGarden === garden) activeGarden = null;
        if (activeGardenGame === gardenGame) activeGardenGame = null;
        saveState(roomState);
        const i = debugGames.indexOf(gardenGame);
        if (i >= 0) debugGames.splice(i, 1);
        gardenGame.destroy(true);
        garden.destroy();
      },
    };
  };

  // The village, through the winter gate. It is not a ScreenManager screen: this file mounts and tears it down,
  // one at a time with the manager's screen. Its game and layout are kept together so both go at once.
  let villageView: { layout: VillageLayout; game: Phaser.Game } | null = null;
  let activeShop: ShopDialog | null = null;
  const VILLAGE_WALK_LINE = 'TAP THE GATE ON THE RIGHT TO WALK BACK TO THE WINTER GARDEN.';
  const unmountVillage = () => {
    activeShop?.close();
    activeShop = null;
    if (!villageView) return;
    const { layout, game } = villageView;
    villageView = null;
    const i = debugGames.indexOf(game);
    if (i >= 0) debugGames.splice(i, 1);
    game.destroy(true);
    layout.destroy();
  };
  // The boy's return point in the village: the village goes and the garden he entered from shows again.
  const returnToGarden = () => {
    returnFromVillage(store);
    unmountVillage();
    manager.show('garden');
  };
  // A tap on a market stall: the shop opens over the village; purchases are saved as they happen.
  const openShop = (shopId: string) => {
    activeShop?.close();
    activeShop = openShopDialog({
      state: store.state,
      shopId,
      onChange: () => saveState(store.state),
      onClose: () => {
        activeShop = null;
      },
    });
  };
  // Shows the village: the winter garden (or any screen) goes first, then the village with its arrival lines.
  const enterVillage = () => {
    store.update((s) => {
      s.screen = 'village';
      s.position = { ...villageRoom.spawn! };
    });
    manager.clear();
    unmountVillage();
    const village = createVillageLayout({
      dialogue: VILLAGE_ARRIVAL_LINES,
      store,
      onWalk: () => village.say(VILLAGE_WALK_LINE),
      onShell: () => village.say(villageHint(store.state)),
    });
    host.prepend(village.root);
    const game = newGame(village.viewport, VillageScene);
    debugGames.push(game);
    game.registry.set(VILLAGE_PARCELS_KEY, store.state.parcels);
    game.registry.set(VILLAGE_HOOKS_KEY, {
      onReturn: returnToGarden,
      onStall: openShop,
      // A parcel the boy reached: the snow job rule pays for it and counts it; the Journey Log records it.
      onParcel: () => {
        let pickup = { finished: true, parcels: 0 };
        store.update((s) => {
          const r = pickUpParcel({ purse: s.purse, parcels: s.parcels });
          pickup = r;
          if (r.finished) return;
          s.purse = r.purse;
          s.parcels = r.parcels;
          s.journal.push(`Picked up parcel ${r.parcels} of ${PARCEL_LIMIT} on the snow job`);
        });
        if (pickup.finished) return;
        village.say(
          pickup.parcels < PARCEL_LIMIT
            ? 'GOT A PARCEL. ONE COIN FOR THE PURSE.'
            : 'THAT IS THE LAST PARCEL. THE SNOW JOB IS DONE.',
        );
      },
    });
    game.scale.refresh();
    villageView = { layout: village, game };
  };

  const WINTER_LINE = 'SNOW IS FALLING... THE FESTIVAL LIGHTS ARE ON THE PATH!';
  const mountWinter = (ctx: ScreenContext): ScreenHandle => {
    const winter = createWinterLayout({ dialogue: [takeSavedLine(WINTER_LINE)], store });
    activeWinter = winter;
    const winterGame = newGame(winter.viewport, WinterScene);
    debugGames.push(winterGame);
    winterGame.registry.set(WINTER_STATE_KEY, roomState);
    winterGame.registry.set(WINTER_HOOKS_KEY, {
      onDoorTap: () => {
        // The cottage door leads back into the boy's room.
        store.update((s) => {
          s.journal.push(WENT_BACK_IN_JOURNAL);
          s.world = boysRoom.id;
        });
        ctx.goTo('room');
      },
      onInspect: (line: string) => winter.say(line),
      // The carrot builds the snowman at the snowman spot; the boy's line (or the hint) is shown after the inspect line.
      onSnowmanSpot: () => winter.say(useCarrotAtSnowman(store).text),
      onGateTap: () => {
        recordVillageEntry(store, 'winter-garden');
        enterVillage();
      },
    });
    // Saves the boy's position on the winter screen whenever it changes, as the garden does.
    let last = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
    const timer = setInterval(() => {
      const key = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
      if (key === last) return;
      last = key;
      saveState(roomState);
    }, 300);
    return {
      root: winter.root,
      refresh: () => winterGame.scale.refresh(),
      destroy: () => {
        clearInterval(timer);
        if (activeWinter === winter) activeWinter = null;
        saveState(roomState);
        const i = debugGames.indexOf(winterGame);
        if (i >= 0) debugGames.splice(i, 1);
        winterGame.destroy(true);
        winter.destroy();
      },
    };
  };

  // The Green Forest: one small walkable screen. The seed bag goes into the backpack, the lantern line goes in the
  // dialogue, and the trail walks the boy back to the garden.
  const FOREST_LINE = 'TREES ALL AROUND. SUNLIGHT COMES DOWN THROUGH THE LEAVES.';
  const mountForest = (ctx: ScreenContext): ScreenHandle => {
    const forest = createForestLayout({ dialogue: [takeSavedLine(FOREST_LINE)], store });
    const forestGame = newGame(forest.viewport, ForestScene);
    debugGames.push(forestGame);
    forestGame.registry.set(FOREST_STATE_KEY, roomState);
    const hooks: ForestHooks = {
      onTakeSeedBag: () => takeSeedBag(store),
      onInspect: (line: string) => forest.say(line),
      // The ranger's reply goes in the forest dialogue, saved with the game like the lantern's line.
      onRanger: () => forest.say(talkToRanger(store).text),
      // Leaving the forest clears its line, so the garden does not show the ranger's reply.
      onTrailTap: () => {
        forest.say('');
        ctx.goTo('garden');
      },
    };
    forestGame.registry.set(FOREST_HOOKS_KEY, hooks);
    // Saves the boy's position on the forest screen whenever it changes, as the winter screen does.
    let last = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
    const timer = setInterval(() => {
      const key = `${roomState.screen}|${roomState.position.x},${roomState.position.y}`;
      if (key === last) return;
      last = key;
      saveState(roomState);
    }, 300);
    return {
      root: forest.root,
      refresh: () => forestGame.scale.refresh(),
      destroy: () => {
        clearInterval(timer);
        saveState(roomState);
        const i = debugGames.indexOf(forestGame);
        if (i >= 0) debugGames.splice(i, 1);
        forestGame.destroy(true);
        forest.destroy();
      },
    };
  };

  const manager = createScreenManager({
    host,
    store,
    spawns: {
      room: ROOM_SPAWN,
      // The walkable outside screen is the winter screen when the winter world is the one chosen.
      get garden(): Point {
        return roomState.world === winterRoom.id
          ? (winterRoom.spawn ?? { x: 160, y: 150 })
          : (gardenRoom.spawn ?? { x: 165, y: 65 });
      },
      forest: forestRoom.spawn ?? { x: 160, y: 130 },
    },
    screens: {
      room: mountRoom,
      garden: (ctx) => (roomState.world === winterRoom.id ? mountWinter(ctx) : mountGarden(ctx)),
      forest: mountForest,
    },
  });
  // Mounts the saved screen with the saved position, looted objects, inventory and journal.
  // A saved village mounts the village itself, not the room the manager would fall back to.
  if (roomState.screen === 'village') enterVillage();
  else manager.restore();
  inventoryButton = mountInventoryButton(host, {
    onOpen: () => {
      // The first open of the Backpack is saved, which takes the marker away for good.
      if (!roomState.backpackOpened) {
        store.update((s) => {
          s.backpackOpened = true;
        });
        syncBackpackMarker();
      }
      // Room visible: its own pane. Garden / outside view (room absent or hidden): a shared pane on the host.
      if (activeRoom && !activeRoom.root.hidden && activeRoom.inventory) {
        activeRoom.inventory.open();
        return;
      }
      if (!hudPane) {
        // Over the garden the patch is where a seed fits while it is empty; USE plants through the garden's action.
        hudPane = createInventoryPane({
          state: roomState,
          place: () => (activeGardenGame && roomState.patch === 'empty' ? SOIL_PATCH_PLACE : ''),
          onUse: (itemId) => {
            if (itemId !== 'seed') return;
            (activeGardenGame?.scene.getScene(GARDEN_SCENE_KEY) as GardenScene | undefined)?.plantAtPatch();
          },
        });
        host.appendChild(hudPane.root);
      }
      hudPane.open();
    },
  });
  syncBackpackMarker();
  // Beside the bag on the room, outside view and garden. The confirm dialog decides whether to reset.
  const startOverButton = mountStartOverButton(host, {
    onStartOver: () => {
      openConfirmDialog({ onConfirm: resetGame });
    },
  });

  // Shell WHAT NEXT?: the idea dialog for the screen on show, with the open object or door chosen.
  // Reads the screen from the saved state: 'outside' while the outside view is open over the room.
  const openWhatNext = () => {
    const shown = roomState.screen;
    let screen: SuggestionScreen;
    let roomId: string;
    let objectId: string | undefined;
    let say: (text: string) => void;
    if (shown === 'village') {
      // The village: the idea dialog names the village; its reply shows in the village dialogue box.
      screen = 'village';
      roomId = villageRoom.id;
      say = (t) => villageView?.layout.say(t);
    } else if (shown === 'garden' && roomState.world === winterRoom.id) {
      // The winter world's walkable screen: the suggestion names the winter screen.
      screen = 'winter';
      roomId = winterRoom.id;
      say = (t) => activeWinter?.say(t);
    } else if (shown === 'garden') {
      screen = 'garden';
      roomId = gardenRoom.id;
      say = (t) => activeGarden?.say(t);
    } else if (shown === 'outside') {
      // The outside view has no open object or door choice of its own: the idea is for anything here.
      screen = 'outside';
      roomId = OUTSIDE_ROOM_ID;
      say = (t) => activeRoom?.say(t);
    } else {
      screen = 'room';
      roomId = boysRoom.id;
      // A door choice open over the room is the door; otherwise the object whose controls are showing.
      objectId = activeRoom?.doorChoice.isOpen() ? 'door' : activeRoom?.actions?.openObjectId() ?? undefined;
      say = (t) => activeRoom?.say(t);
    }
    const target = { screen, roomId, objectId: objectId ?? '' };
    void listRecentSuggestions(target).then((recent) => {
      if (!mountedAlive) return;
      suggestion?.close();
      // The dialog veil (L40) sits under the WHAT NEXT? button (L50), so the button steps aside while the dialog is open.
      whatNextButtonRef?.root.setAttribute('hidden', '');
      suggestion = openSuggestionDialog({
        screen,
        objectId,
        recent,
        onSend: async (submission) => {
          await postSuggestion({ ...target, objectId: submission.objectId, action: submission.action, prompt: submission.prompt });
          if (mountedAlive) say(SAVED_IDEA_LINE);
        },
        onClose: () => {
          whatNextButtonRef?.root.removeAttribute('hidden');
        },
      });
    });
  };
  const whatNextButton = mountWhatNextButton(host, { onOpen: openWhatNext });
  whatNextButtonRef = whatNextButton;

  teardownGame = () => {
    mountedAlive = false;
    suggestion?.close();
    suggestion = null;
    // Close the outside view first: its close re-measures the room, which must still be mounted.
    outsideView?.close();
    outsideView = null;
    doorLookView?.destroy();
    doorLookView = null;
    closeWindowView();
    closeShellScreen();
    manager.clear();
    unmountVillage();
    worldChoice.destroy();
    activeWinter = null;
    hudPane?.destroy();
    hudPane = null;
    inventoryButton?.destroy();
    inventoryButton = undefined;
    startOverButton.destroy();
    whatNextButton.destroy();
    whatNextButtonRef = null;
  };

  // Reload while looking outside: the room is mounted underneath, so the outside view of the saved world reopens over it.
  if (reopenOutside) openOutside?.(roomState.world === winterRoom.id ? 'winter' : 'garden');
}
