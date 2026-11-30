import { create } from 'zustand';
import { ApiError, getCurrentRound, type Round } from '../api/client';
import { describeRoundError } from '../lib/roundError';
import type Phaser from 'phaser';
import type { CanvasLayout } from '../lib/anchor';
import { flushSessionNow, notifySession } from '../runtime/sessionAutosave';
import { readSession } from '../runtime/sessionSnapshot';
import { setTuneEnabled } from '../phaser/tuneGuard';

export type ModalId = 'contribution';

export interface UiState {
  drawerOpen: boolean;
  canvasLayout: CanvasLayout | undefined;
  setCanvasLayout: (l: CanvasLayout) => void;
  /** The running Phaser game, read by the object overlay to follow game.scale. */
  game: Phaser.Game | null;
  setGame: (g: Phaser.Game | null) => void;
  modal: ModalId | null;
  toggleDrawer: () => void;
  openModal: (id: ModalId) => void;
  closeModal: () => void;
  soundEnabled: boolean;
  settingsOpen: boolean;
  toggleSound: () => void;
  toggleSettings: () => void;
  round: Round | undefined;
  roundLoading: boolean;
  roundError: string | undefined;
  loadRound: () => Promise<void>;
}

export const useUiStore = create<UiState>()((set) => ({
  drawerOpen: false,
  canvasLayout: undefined,
  setCanvasLayout: (l) => set({ canvasLayout: l }),
  game: null,
  setGame: (g) => set({ game: g }),
  modal: null,
  toggleDrawer: () => set((s) => ({ drawerOpen: !s.drawerOpen })),
  openModal: (id) => set({ modal: id }),
  closeModal: () => set({ modal: null }),
  soundEnabled: readSession()?.soundEnabled ?? true,
  settingsOpen: false,
  toggleSound: () => {
    set((s) => ({ soundEnabled: !s.soundEnabled }));
    notifySession();
    flushSessionNow();
  },
  toggleSettings: () => set((s) => ({ settingsOpen: !s.settingsOpen })),
  round: undefined,
  roundLoading: true,
  roundError: undefined,
  loadRound: async () => {
    set({ roundLoading: true, roundError: undefined });
    try {
      set({ round: (await getCurrentRound()) ?? undefined });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        set({ round: undefined });
      } else {
        set({ roundError: describeRoundError(e) });
      }
    } finally {
      set({ roundLoading: false });
    }
  },
}));

// The tune follows soundEnabled at creation (hydrate from the session) and on every change, including setState.
setTuneEnabled(useUiStore.getState().soundEnabled);
useUiStore.subscribe((state, prev) => {
  if (state.soundEnabled !== prev.soundEnabled) setTuneEnabled(state.soundEnabled);
});
