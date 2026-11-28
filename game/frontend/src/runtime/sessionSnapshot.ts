import { createInitialState } from '@game/state/gameState';
import { deserializeState } from '@game/state/persistence';
import type { GameState } from '@game/state/types';
import { STORAGE_KEY } from './storage';
import { scene, world } from './content';

export const SESSION_KEY = 'worldseed:session:v2';
export const SESSION_VERSION = 2;

export type StoryLogEntry = { speaker: string; text: string };

export type SessionSnapshot = {
  version: 2;
  started: boolean;
  currentScene: string;
  boy: { x: number; facing: 'left' | 'right' } | null;
  storyLog: StoryLogEntry[];
  story: { speaker: string; line: string; choices: string[] };
  openTab: 'inventory' | 'log';
  panelCollapsed: boolean;
  soundEnabled: boolean;
  state: GameState;
};

const EMPTY_STORY: SessionSnapshot['story'] = { speaker: '', line: '', choices: [] };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Builds a v2 snapshot. currentScene is always taken from the core state. */
export function buildSnapshot(i: Omit<SessionSnapshot, 'version' | 'currentScene'>): SessionSnapshot {
  return { version: 2, ...i, currentScene: i.state.currentScene };
}

function parseBoy(value: unknown): SessionSnapshot['boy'] {
  if (!isPlainObject(value)) return null;
  const { x, facing } = value;
  if (typeof x !== 'number' || !Number.isFinite(x)) return null;
  if (facing !== 'left' && facing !== 'right') return null;
  return { x, facing };
}

function parseStoryLog(value: unknown): StoryLogEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: StoryLogEntry[] = [];
  for (const entry of value) {
    if (isPlainObject(entry) && typeof entry.speaker === 'string' && typeof entry.text === 'string') {
      entries.push({ speaker: entry.speaker, text: entry.text });
    }
  }
  return entries;
}

function parseStory(value: unknown): SessionSnapshot['story'] {
  if (!isPlainObject(value)) return { ...EMPTY_STORY, choices: [] };
  const { speaker, line, choices } = value;
  if (typeof speaker !== 'string' || typeof line !== 'string') return { ...EMPTY_STORY, choices: [] };
  if (!Array.isArray(choices) || !choices.every((c) => typeof c === 'string')) {
    return { ...EMPTY_STORY, choices: [] };
  }
  return { speaker, line, choices: [...(choices as string[])] };
}

/**
 * Parses a snapshot from a JSON string or an already-parsed value. Returns null only for
 * unreadable JSON or non-object values. A missing or older version is accepted; a missing
 * or unreadable core state falls back to createInitialState(). Missing or invalid optional
 * fields fall back to defaults. Never throws.
 */
export function parseSnapshot(raw: unknown): SessionSnapshot | null {
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!isPlainObject(value)) return null;

  let state: GameState;
  try {
    state = deserializeState(JSON.stringify({ version: 1, state: value.state }));
  } catch {
    state = createInitialState(world, scene);
  }

  return {
    version: 2,
    started: typeof value.started === 'boolean' ? value.started : true,
    currentScene: state.currentScene,
    boy: parseBoy(value.boy),
    storyLog: parseStoryLog(value.storyLog),
    story: parseStory(value.story),
    openTab: value.openTab === 'log' ? 'log' : 'inventory',
    panelCollapsed: typeof value.panelCollapsed === 'boolean' ? value.panelCollapsed : false,
    soundEnabled: typeof value.soundEnabled === 'boolean' ? value.soundEnabled : true,
    state,
  };
}

/** Resolves window.localStorage without throwing (access itself can throw in some browsers). */
function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads the session. Prefers the v2 key; a corrupt v2 value is removed and yields null.
 * With no v2 key, upgrades the legacy v1 save (kept in storage) to a snapshot. Never throws.
 */
export function readSession(storage: Storage | null = defaultStorage()): SessionSnapshot | null {
  if (!storage) return null;

  let raw: string | null;
  try {
    raw = storage.getItem(SESSION_KEY);
  } catch {
    return null;
  }

  if (raw !== null) {
    const snapshot = parseSnapshot(raw);
    if (snapshot) return snapshot;
    try {
      storage.removeItem(SESSION_KEY);
    } catch {
      // Removal failure is ignored: the corrupt value simply stays unread.
    }
    return null;
  }

  let legacy: string | null;
  try {
    legacy = storage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
  if (legacy === null) return null;

  try {
    const state = deserializeState(legacy);
    return buildSnapshot({
      started: true,
      boy: null,
      storyLog: [],
      story: { speaker: '', line: '', choices: [] },
      openTab: 'inventory',
      panelCollapsed: false,
      soundEnabled: true,
      state,
    });
  } catch {
    return null;
  }
}

/** Writes the session under SESSION_KEY. Returns false when storage fails. Never throws. */
export function writeSession(snapshot: SessionSnapshot, storage: Storage | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}
