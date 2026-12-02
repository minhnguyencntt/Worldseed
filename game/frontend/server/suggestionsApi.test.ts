// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSuggestionsHandler } from './suggestionsApi'
import { openSuggestionsStore } from './suggestionsStore'

const URL_PATH = '/api/suggestions'
const valid = { screen: 'explore', roomId: 'garden', objectId: 'gate', action: 'INSPECT', prompt: 'a gate of vines' }

let dir: string
let dbPath: string
let server: Server
let base: string

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'suggestions-api-'))
  dbPath = join(dir, 'test.db')
  const handler = createSuggestionsHandler({ dbPath })
  server = createServer((req, res) => {
    handler(req, res, () => {
      res.statusCode = 404
      res.end('next')
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})

afterEach(async () => {
  await new Promise<void>((r) => server.close(() => r()))
  rmSync(dir, { recursive: true, force: true })
})

const post = (body: unknown) =>
  fetch(base + URL_PATH, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

async function list(roomId = 'garden', objectId = 'gate') {
  const res = await fetch(`${base}${URL_PATH}?roomId=${roomId}&objectId=${objectId}`)
  expect(res.status).toBe(200)
  const json = await res.json()
  return (Array.isArray(json) ? json : json.suggestions) as Array<{ prompt: string; action: string; screen: string }>
}

function storedCount() {
  const store = openSuggestionsStore(dbPath)
  try {
    return store.list('garden', 'gate').length
  } finally {
    store.close()
  }
}

describe('suggestions API handler', () => {
  it('stores a valid POST and lists it for the room and object', async () => {
    const res = await post(valid)
    expect(res.status).toBe(201)
    const items = await list()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ screen: 'explore', action: 'INSPECT', prompt: 'a gate of vines' })
  })

  for (const action of ['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING']) {
    it(`answers 201 and lists the ${action} action as chosen`, async () => {
      const res = await post({ ...valid, action })
      expect(res.status).toBe(201)
      const items = await list()
      expect(items).toHaveLength(1)
      expect(items[0].action).toBe(action)
    })
  }

  for (const action of ['open', 'look', 'take', 'use', 'talk', 'inspect', '']) {
    it(`answers 400 and stores nothing for the action "${action}"`, async () => {
      const res = await post({ ...valid, action })
      expect(res.status).toBe(400)
      expect(storedCount()).toBe(0)
    })
  }

  it('stores a POST with an empty objectId and lists it with its screen', async () => {
    const res = await post({ ...valid, objectId: '', action: 'ANYTHING', prompt: 'whole room' })
    expect(res.status).toBe(201)
    const items = await list('garden', '')
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ screen: 'explore', action: 'ANYTHING', prompt: 'whole room' })
    expect(await list()).toEqual([])
  })

  it('stores a POST without an objectId field as an empty object', async () => {
    const { objectId: _omit, ...rest } = valid
    const res = await post(rest)
    expect(res.status).toBe(201)
    expect(await list('garden', '')).toHaveLength(1)
  })

  it('lists old rows without a screen', async () => {
    const old = new Database(dbPath)
    old.exec(`CREATE TABLE suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT NOT NULL, object_id TEXT NOT NULL,
      action TEXT NOT NULL, prompt TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO suggestions (room_id, object_id, action, prompt, created_at) VALUES (?,?,?,?,?)')
      .run('garden', 'gate', 'inspect', 'old prompt', 1000)
    old.close()
    expect((await list()).map((s) => s.prompt)).toEqual(['old prompt'])
    expect((await post(valid)).status).toBe(201)
    expect((await list()).map((s) => s.prompt)).toEqual(['a gate of vines', 'old prompt'])
  })

  it('lists newest first and only for the requested room and object', async () => {
    await post({ ...valid, prompt: 'first' })
    await new Promise((r) => setTimeout(r, 5))
    await post({ ...valid, prompt: 'second' })
    await post({ ...valid, objectId: 'well', prompt: 'other object' })
    expect((await list()).map((s) => s.prompt)).toEqual(['second', 'first'])
    expect((await list('garden', 'well')).map((s) => s.prompt)).toEqual(['other object'])
    expect(await list('cellar', 'gate')).toEqual([])
  })

  it('accepts a 500-character prompt', async () => {
    const res = await post({ ...valid, prompt: 'x'.repeat(500) })
    expect(res.status).toBeLessThan(300)
    expect(storedCount()).toBe(1)
  })

  const bad: Array<[string, unknown]> = [
    ['unknown action', { ...valid, action: 'explode' }],
    ['non-string action', { ...valid, action: 7 }],
    ['missing action', { screen: 'explore', roomId: 'garden', objectId: 'gate', prompt: 'x' }],
    ['empty prompt', { ...valid, prompt: '' }],
    ['over-500 prompt', { ...valid, prompt: 'x'.repeat(501) }],
    ['missing prompt', { screen: 'explore', roomId: 'garden', objectId: 'gate', action: 'INSPECT' }],
    ['bad room id', { ...valid, roomId: '../etc' }],
    ['empty room id', { ...valid, roomId: '' }],
    ['bad object id', { ...valid, objectId: 'a b/c' }],
    ['non-string object id', { ...valid, objectId: 42 }],
    ['missing screen', { roomId: 'garden', objectId: 'gate', action: 'INSPECT', prompt: 'x' }],
    ['non-string screen', { ...valid, screen: 3 }],
    ['empty screen', { ...valid, screen: '' }],
    ['missing room id', { screen: 'explore', objectId: 'gate', action: 'INSPECT', prompt: 'x' }],
    ['non-string room id', { ...valid, roomId: 9 }],
    ['non-string prompt', { ...valid, prompt: 9 }],
    ['invalid JSON', '{not json'],
    ['non-object JSON', '[1,2]'],
  ]
  for (const [name, body] of bad) {
    it(`answers 400 and stores nothing for ${name}`, async () => {
      const res = await post(body)
      expect(res.status).toBe(400)
      expect(storedCount()).toBe(0)
    })
  }

  it('answers 400 for a GET with invalid ids', async () => {
    const res = await fetch(`${base}${URL_PATH}?roomId=../x&objectId=gate`)
    expect(res.status).toBe(400)
  })

  it('passes other URLs on to the next middleware', async () => {
    const res = await fetch(`${base}/something-else`)
    expect(await res.text()).toBe('next')
  })
})

describe('suggestions API screen filter', () => {
  const ideas = async () => {
    for (const screen of ['room', 'outside', 'garden']) {
      expect((await post({ ...valid, screen, objectId: '', action: 'ANYTHING', prompt: `${screen} idea` })).status).toBe(201)
    }
  }
  const get = async (query: string) => {
    const res = await fetch(`${base}${URL_PATH}?roomId=garden&objectId=${query}`)
    expect(res.status).toBe(200)
    return ((await res.json()) as Array<{ prompt: string }>).map((r) => r.prompt).sort()
  }

  it('returns only the outside ideas with screen=outside', async () => {
    await ideas()
    expect(await get('&screen=outside')).toEqual(['outside idea'])
  })

  it('returns all ideas without a screen, including old rows', async () => {
    const old = new Database(dbPath)
    old.exec(`CREATE TABLE suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room_id TEXT NOT NULL, object_id TEXT NOT NULL,
      action TEXT NOT NULL, prompt TEXT NOT NULL, created_at INTEGER NOT NULL)`)
    old.prepare('INSERT INTO suggestions (room_id, object_id, action, prompt, created_at) VALUES (?,?,?,?,?)')
      .run('garden', '', 'ANYTHING', 'old idea', 1000)
    old.close()
    await ideas()
    expect(await get('')).toEqual(['garden idea', 'old idea', 'outside idea', 'room idea'])
  })
})
