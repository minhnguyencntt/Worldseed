import { create } from 'zustand';
import type { SessionSnapshot, StoryLogEntry } from '../runtime/sessionSnapshot';

/** Session fields that are not part of the core game state. Sound lives in uiStore. */
export interface SessionFields {
  started: boolean;
  boy: SessionSnapshot['boy'];
  storyLog: StoryLogEntry[];
  story: SessionSnapshot['story'];
  openTab: SessionSnapshot['openTab'];
  panelCollapsed: boolean;
}

export interface SessionStoreState extends SessionFields {
  setSession: (partial: Partial<SessionFields>) => void;
  reset: () => void;
}

function defaultFields(): SessionFields {
  return {
    started: false,
    boy: null,
    storyLog: [],
    story: { speaker: '', line: '', choices: [] },
    openTab: 'inventory',
    panelCollapsed: false,
  };
}

/** Holds the session fields the snapshot stores next to the core game state. Data only. */
export const useSessionStore = create<SessionStoreState>()((set) => ({
  ...defaultFields(),
  setSession: (partial) => set(partial),
  reset: () => set(defaultFields()),
}));
