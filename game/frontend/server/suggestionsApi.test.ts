// @vitest-environment node
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSuggestionsHandler } from './suggestionsApi'
import { openSuggestionsStore } from './suggestionsStore'

const URL_PATH = '/api/suggestions'
const valid = { roomId: 'garden', objectId: 'gate', action: 'inspect', prompt: 'a gate of vines' }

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
  return (Array.isArray(json) ? json : json.suggestions) as Array<{ prompt: string; action: string }>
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
    expect(items[0]).toMatchObject({ action: 'inspect', prompt: 'a gate of vines' })
  })

  for (const action of ['inspect', 'search', 'loot']) {
    it(`answers 201 and lists the ${action} action as chosen`, async () => {
      const res = await post({ ...valid, action })
      expect(res.status).toBe(201)
      const items = await list()
      expect(items).toHaveLength(1)
      expect(items[0].action).toBe(action)
    })
  }

  for (const action of ['open', 'look', 'take', 'use', 'talk', 'INSPECT', '']) {
    it(`answers 400 and stores nothing for the action "${action}"`, async () => {
      const res = await post({ ...valid, action })
      expect(res.status).toBe(400)
      expect(storedCount()).toBe(0)
    })
  }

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
    ['missing action', { roomId: 'garden', objectId: 'gate', prompt: 'x' }],
    ['empty prompt', { ...valid, prompt: '' }],
    ['over-500 prompt', { ...valid, prompt: 'x'.repeat(501) }],
    ['missing prompt', { roomId: 'garden', objectId: 'gate', action: 'inspect' }],
    ['bad room id', { ...valid, roomId: '../etc' }],
    ['empty room id', { ...valid, roomId: '' }],
    ['bad object id', { ...valid, objectId: 'a b/c' }],
    ['non-string object id', { ...valid, objectId: 42 }],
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
