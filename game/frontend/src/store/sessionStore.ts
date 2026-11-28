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
  /** Appends one entry to the end of the story log. */
  appendStory: (entry: StoryLogEntry) => void;
  /** Replaces the story panel line; an empty story means no line is active. */
  setStory: (story: SessionFields['story']) => void;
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
  appendStory: (entry) => set((s) => ({ storyLog: [...s.storyLog, entry] })),
  setStory: (story) => set({ story }),
  reset: () => set(defaultFields()),
}));
