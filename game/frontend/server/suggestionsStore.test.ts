// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, sep } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openSuggestionsStore, resolveDbPath } from './suggestionsStore'

const ENV_VAR = 'WORLDSEED_DB_PATH'

let dir: string
let file: string
const opened: Array<{ close: () => void }> = []

function open(path = file) {
  const store = openSuggestionsStore(path)
  opened.push(store)
  return store
}

const base = { screen: 'explore', roomId: 'garden', objectId: 'gate', action: 'INSPECT', prompt: 'a gate of vines' }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'suggestions-'))
  file = join(dir, 'test.db')
})

afterEach(() => {
  vi.useRealTimers()
  for (const s of opened.splice(0)) {
    try { s.close() } catch { /* already closed */ }
  }
  rmSync(dir, { recursive: true, force: true })
})

describe('suggestionsStore', () => {
  it('stores every allowed action as chosen', () => {
    const store = open()
    for (const action of ['SEARCH', 'LOOT', 'ANYTHING']) store.add({ ...base, action, prompt: action })
    expect(store.list('garden', 'gate').map((r) => r.action).sort()).toEqual(['ANYTHING', 'LOOT', 'SEARCH'])
  })

  it('stores and lists the screen', () => {
    const store = open()
    store.add({ ...base, screen: 'inventory' })
    expect(store.list('garden', 'gate')[0]).toMatchObject({ screen: 'inventory', roomId: 'garden' })
  })

  it('stores a suggestion with an empty objectId and lists it', () => {
    const store = open()
    store.add({ ...base, objectId: '', action: 'ANYTHING', prompt: 'whole room' })
    store.add(base)
    const rows = store.list('garden', '')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ screen: 'explore', objectId: '', action: 'ANYTHING', prompt: 'whole room' })
  })

  it('refuses a missing or non-string screen, roomId or prompt and stores nothing', () => {
    const store = open()
    const bad: unknown[] = [
      { ...base, screen: undefined }, { ...base, screen: 5 }, { ...base, screen: '' },
      { ...base, roomId: undefined }, { ...base, roomId: 5 }, { ...base, roomId: '' },
      { ...base, prompt: undefined }, { ...base, prompt: 5 },
    ]
    for (const input of bad) expect(() => store.add(input as never)).toThrow()
    expect(store.list('garden', 'gate')).toEqual([])
  })

  it('still lists old rows that have no screen and keeps accepting new ones', () => {
    const old = new Database(file)
    old.exec(`CREATE TABLE suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT NOT NULL, object_id TEXT NOT NULL,
      action TEXT NOT NULL, prompt TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO suggestions (room_id, object_id, action, prompt, created_at) VALUES (?,?,?,?,?)')
      .run('garden', 'gate', 'inspect', 'old prompt', 1000)
    old.close()
    const store = open()
    expect(store.list('garden', 'gate')).toHaveLength(1)
    expect(store.list('garden', 'gate')[0]).toMatchObject({ roomId: 'garden', objectId: 'gate', prompt: 'old prompt' })
    store.add(base)
    expect(store.list('garden', 'gate').map((r) => r.prompt)).toEqual([base.prompt, 'old prompt'])
  })

  it('refuses other actions and stores no row', () => {
    const store = open()
    for (const action of ['open', 'look', 'take', 'use', 'talk', 'inspect', 'explode', '']) {
      expect(() => store.add({ ...base, action })).toThrow()
    }
    expect(store.list('garden', 'gate')).toEqual([])
  })

  it('lists nothing from an empty database', () => {
    expect(open().list('garden', 'gate')).toEqual([])
  })

  it('returns an added suggestion with its time', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'))
    const store = open()
    store.add(base)
    const rows = store.list('garden', 'gate')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject(base)
    expect(new Date(rows[0].createdAt).getTime()).toBe(Date.parse('2026-01-02T03:04:05.000Z'))
  })

  it('lists newest first', () => {
    vi.useFakeTimers()
    const store = open()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    store.add({ ...base, prompt: 'first' })
    vi.setSystemTime(new Date('2026-01-01T00:00:10.000Z'))
    store.add({ ...base, prompt: 'second' })
    vi.setSystemTime(new Date('2026-01-01T00:00:20.000Z'))
    store.add({ ...base, prompt: 'third' })
    expect(store.list('garden', 'gate').map((r) => r.prompt)).toEqual(['third', 'second', 'first'])
  })

  it('does not return other rooms or objects', () => {
    vi.useFakeTimers()
    const store = open()
    vi.setSystemTime(1_000_000)
    store.add(base)
    vi.setSystemTime(2_000_000)
    store.add({ ...base, roomId: 'cave', prompt: 'other room' })
    vi.setSystemTime(3_000_000)
    store.add({ ...base, objectId: 'well', prompt: 'other object' })
    expect(store.list('garden', 'gate').map((r) => r.prompt)).toEqual([base.prompt])
    expect(store.list('cave', 'gate').map((r) => r.prompt)).toEqual(['other room'])
    expect(store.list('garden', 'well').map((r) => r.prompt)).toEqual(['other object'])
    expect(store.list('cave', 'well')).toEqual([])
  })

  it('still returns data after closing and reopening the file', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-05-05T05:05:05.000Z'))
    const first = open()
    first.add(base)
    const before = first.list('garden', 'gate')
    first.close()

    const second = open()
    const after = second.list('garden', 'gate')
    expect(after).toHaveLength(1)
    expect(after).toEqual(before)
    vi.setSystemTime(new Date('2026-05-05T05:05:09.000Z'))
    second.add({ ...base, prompt: 'later' })
    expect(second.list('garden', 'gate').map((r) => r.prompt)).toEqual(['later', base.prompt])
  })
})

describe('suggestionsStore screen filter', () => {
  const seed = (store: ReturnType<typeof open>) => {
    for (const screen of ['room', 'outside', 'garden']) {
      store.add({ ...base, screen, objectId: '', roomId: 'garden', action: 'ANYTHING', prompt: `${screen} idea` })
    }
  }

  it('returns only ideas stored for the given screen', () => {
    const store = open()
    seed(store)
    expect((store.list as (...a: string[]) => { prompt: string }[])('garden', '', 'outside').map((r) => r.prompt))
      .toEqual(['outside idea'])
  })

  it('lists everything, including old rows with an empty screen, when no screen is given', () => {
    const old = new Database(file)
    old.exec(`CREATE TABLE suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT NOT NULL, object_id TEXT NOT NULL,
      action TEXT NOT NULL, prompt TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO suggestions (room_id, object_id, action, prompt, created_at) VALUES (?,?,?,?,?)')
      .run('garden', '', 'ANYTHING', 'old idea', 1000)
    old.close()
    const store = open()
    seed(store)
    expect(store.list('garden', '').map((r) => r.prompt).sort())
      .toEqual(['garden idea', 'old idea', 'outside idea', 'room idea'])
  })
})

describe('resolveDbPath', () => {
  it('uses the environment variable when set', () => {
    expect(resolveDbPath({ [ENV_VAR]: '/some/where/x.db' })).toBe('/some/where/x.db')
  })

  it('defaults to game/data/worldseed.db', () => {
    const p = resolveDbPath({})
    expect(isAbsolute(p)).toBe(true)
    expect(p.endsWith(['game', 'data', 'worldseed.db'].join(sep))).toBe(true)
  })

  it('defaults when the variable is empty', () => {
    expect(resolveDbPath({ [ENV_VAR]: '' }).endsWith(['game', 'data', 'worldseed.db'].join(sep))).toBe(true)
  })

  it('opens the store at the path given by the environment variable', () => {
    const envFile = join(dir, 'env.db')
    const prev = process.env[ENV_VAR]
    process.env[ENV_VAR] = envFile
    try {
      const store = openSuggestionsStore()
      opened.push(store)
      store.add(base)
      store.close()
      expect(open(envFile).list('garden', 'gate')).toHaveLength(1)
    } finally {
      if (prev === undefined) delete process.env[ENV_VAR]
      else process.env[ENV_VAR] = prev
    }
  })
})

describe('.gitignore', () => {
  it('ignores the database file', () => {
    const out = execFileSync('git', ['check-ignore', 'game/data/worldseed.db'], {
      cwd: join(__dirname, '..', '..', '..'),
      encoding: 'utf8',
    })
    expect(out.trim()).toBe('game/data/worldseed.db')
  })
})

describe('real game database guard', () => {
  const realDb = () => {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
    }).trim()
    return join(dirname(common), 'game', 'data', 'worldseed.db')
  }
  const snapshot = (p: string) => (existsSync(p) ? `${statSync(p).mtimeMs}:${statSync(p).size}` : 'absent')
  let saved: string | undefined

  beforeEach(() => {
    saved = process.env[ENV_VAR]
  })
  afterEach(() => {
    if (saved === undefined) delete process.env[ENV_VAR]
    else process.env[ENV_VAR] = saved
  })

  it('throws when opened under a test run with no WORLDSEED_DB_PATH', () => {
    delete process.env[ENV_VAR]
    const before = snapshot(realDb())
    expect(() => openSuggestionsStore()).toThrow()
    expect(snapshot(realDb())).toBe(before)
  })

  it('throws when opened with an empty WORLDSEED_DB_PATH', () => {
    process.env[ENV_VAR] = ''
    expect(() => openSuggestionsStore()).toThrow()
  })

  it('refuses the real game database even when its path is given explicitly', () => {
    const before = snapshot(realDb())
    expect(() => openSuggestionsStore(realDb())).toThrow()
    expect(snapshot(realDb())).toBe(before)
  })

  it('works with a temporary WORLDSEED_DB_PATH and leaves the real database alone', () => {
    const before = snapshot(realDb())
    process.env[ENV_VAR] = file
    const store = openSuggestionsStore()
    opened.push(store)
    store.add(base)
    expect(store.list('garden', 'gate')).toHaveLength(1)
    expect(existsSync(file)).toBe(true)
    expect(snapshot(realDb())).toBe(before)
  })
})
