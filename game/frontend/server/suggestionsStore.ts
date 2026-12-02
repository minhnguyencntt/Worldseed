import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'

export const DB_PATH_ENV = 'WORLDSEED_DB_PATH'

/** The only actions a player can choose for a suggestion. */
export const SUGGESTION_ACTIONS = ['inspect', 'search', 'loot'] as const

export interface SuggestionInput {
  roomId: string
  objectId: string
  action: string
  prompt: string
}

export interface Suggestion extends SuggestionInput {
  id: number
  createdAt: string
}

export interface SuggestionsStore {
  add(input: SuggestionInput): Suggestion
  list(roomId: string, objectId: string): Suggestion[]
  close(): void
}

interface SuggestionRow {
  id: number
  room_id: string
  object_id: string
  action: string
  prompt: string
  created_at: number
}

const DEFAULT_RELATIVE = join('game', 'data', 'worldseed.db')

/** Root of the main checkout (the one that holds the shared .git), even when run from a worktree. */
function mainCheckoutRoot(): string {
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      cwd: dirname(fileURLToPath(import.meta.url)),
      encoding: 'utf8',
    }).trim()
    return dirname(common)
  } catch {
    // Not a git checkout: fall back to the frontend's grandparent folder layout (game/frontend/server).
    return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  }
}

/** Database file path: the environment variable when set, otherwise game/data/worldseed.db in the main checkout. */
export function resolveDbPath(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env[DB_PATH_ENV]
  if (fromEnv) return fromEnv
  return join(mainCheckoutRoot(), DEFAULT_RELATIVE)
}

/** The real game database. Tests and Playwright runs must never open it. */
export function realDbPath(): string {
  return join(mainCheckoutRoot(), DEFAULT_RELATIVE)
}

/** True under Vitest or a Playwright worker. */
function isTestRun(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VITEST) || Boolean(env.TEST_WORKER_INDEX)
}

/**
 * Throws when a test run would open the real game database. With no WORLDSEED_DB_PATH the
 * default path is the real database, so that case throws too.
 */
function guardTestPath(path: string, env: NodeJS.ProcessEnv = process.env): void {
  if (!isTestRun(env)) return
  if (resolve(path) === resolve(realDbPath())) {
    throw new Error(
      `refusing to open the real game database (${path}) during tests; set ${DB_PATH_ENV} to a throwaway file`,
    )
  }
}

function toSuggestion(row: SuggestionRow): Suggestion {
  return {
    id: row.id,
    roomId: row.room_id,
    objectId: row.object_id,
    action: row.action,
    prompt: row.prompt,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

/** Opens (creating if needed) the suggestions database file and returns a store over it. */
export function openSuggestionsStore(path: string = resolveDbPath()): SuggestionsStore {
  guardTestPath(path)
  mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL,
      object_id TEXT NOT NULL,
      action TEXT NOT NULL,
      prompt TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS suggestions_room_object_time
      ON suggestions (room_id, object_id, created_at DESC, id DESC);
  `)

  const insert = db.prepare(
    'INSERT INTO suggestions (room_id, object_id, action, prompt, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  const select = db.prepare(
    'SELECT id, room_id, object_id, action, prompt, created_at FROM suggestions ' +
      'WHERE room_id = ? AND object_id = ? ORDER BY created_at DESC, id DESC',
  )

  return {
    add(input) {
      if (!(SUGGESTION_ACTIONS as readonly string[]).includes(input.action)) {
        throw new Error(`action must be one of ${SUGGESTION_ACTIONS.join(', ')}`)
      }
      const createdAt = Date.now()
      const info = insert.run(input.roomId, input.objectId, input.action, input.prompt, createdAt)
      return {
        id: Number(info.lastInsertRowid),
        roomId: input.roomId,
        objectId: input.objectId,
        action: input.action,
        prompt: input.prompt,
        createdAt: new Date(createdAt).toISOString(),
      }
    },
    list(roomId, objectId) {
      return (select.all(roomId, objectId) as SuggestionRow[]).map(toSuggestion)
    },
    close() {
      db.close()
    },
  }
}
