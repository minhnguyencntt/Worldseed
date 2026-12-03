/**
 * WHAT NEXT? suggestions API on Cloudflare Workers + D1, for the GitHub Pages build.
 * Same routes, validation and JSON as game/frontend/server/suggestionsApi.ts:
 *   GET  /api/suggestions?roomId=&objectId=&screen=  -> rows, newest first
 *   POST /api/suggestions {screen, roomId, objectId, action, prompt} -> 201 row
 */
interface Env {
  DB: D1Database
  POST_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> }
  ALLOWED_ORIGINS: string
}

const PATH = '/api/suggestions'
const ACTIONS = ['INSPECT', 'SEARCH', 'LOOT', 'ANYTHING']
const MAX_PROMPT_LENGTH = 500
const MAX_BODY_BYTES = 16 * 1024
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/
const LIST_LIMIT = 50

class BadRequest extends Error {}

function checkId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new BadRequest(`${field} must be 1-64 letters, digits, "_" or "-"`)
  }
  return value
}

/** An object id may be empty: the idea is then about the whole screen. */
function checkObjectId(value: unknown): string {
  if (value === undefined || value === null || value === '') return ''
  return checkId(value, 'objectId')
}

interface Row {
  id: number
  screen: string
  room_id: string
  object_id: string
  action: string
  prompt: string
  created_at: number
}

function toSuggestion(row: Row) {
  return {
    id: row.id,
    screen: row.screen,
    roomId: row.room_id,
    objectId: row.object_id,
    action: row.action,
    prompt: row.prompt,
    createdAt: new Date(row.created_at).toISOString(),
  }
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  const allowed = env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  if (!allowed.includes(origin)) return {}
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
}

function json(status: number, body: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...cors },
  })
}

async function parseSuggestion(req: Request) {
  const text = await req.text()
  if (text.length > MAX_BODY_BYTES) throw new BadRequest('body too large')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new BadRequest('body must be valid JSON')
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new BadRequest('body must be a JSON object')
  }
  const b = body as Record<string, unknown>
  const screen = checkId(b.screen, 'screen')
  const roomId = checkId(b.roomId, 'roomId')
  const objectId = checkObjectId(b.objectId)
  if (typeof b.action !== 'string' || !ACTIONS.includes(b.action)) {
    throw new BadRequest(`action must be one of ${ACTIONS.join(', ')}`)
  }
  if (typeof b.prompt !== 'string' || b.prompt.trim().length === 0 || b.prompt.length > MAX_PROMPT_LENGTH) {
    throw new BadRequest(`prompt must be 1-${MAX_PROMPT_LENGTH} characters`)
  }
  return { screen, roomId, objectId, action: b.action, prompt: b.prompt }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const cors = corsHeaders(req, env)
    if (url.pathname !== PATH) return json(404, { error: 'not found' }, cors)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    try {
      if (req.method === 'GET') {
        const roomId = checkId(url.searchParams.get('roomId'), 'roomId')
        const objectId = checkObjectId(url.searchParams.get('objectId'))
        const screenParam = url.searchParams.get('screen')
        const screen = screenParam === null ? undefined : checkId(screenParam, 'screen')
        const sql =
          'SELECT id, screen, room_id, object_id, action, prompt, created_at FROM suggestions ' +
          'WHERE room_id = ? AND object_id = ?' +
          (screen === undefined ? '' : ' AND screen = ?') +
          ' ORDER BY created_at DESC, id DESC LIMIT ?'
        const params = screen === undefined ? [roomId, objectId, LIST_LIMIT] : [roomId, objectId, screen, LIST_LIMIT]
        const { results } = await env.DB.prepare(sql).bind(...params).all<Row>()
        return json(200, results.map(toSuggestion), cors)
      }

      if (req.method === 'POST') {
        if (env.POST_LIMIT) {
          const ip = req.headers.get('cf-connecting-ip') ?? 'unknown'
          const { success } = await env.POST_LIMIT.limit({ key: ip })
          if (!success) return json(429, { error: 'too many ideas, try again in a minute' }, cors)
        }
        const input = await parseSuggestion(req)
        const createdAt = Date.now()
        const row = await env.DB.prepare(
          'INSERT INTO suggestions (screen, room_id, object_id, action, prompt, created_at) ' +
            'VALUES (?, ?, ?, ?, ?, ?) RETURNING id, screen, room_id, object_id, action, prompt, created_at',
        )
          .bind(input.screen, input.roomId, input.objectId, input.action, input.prompt, createdAt)
          .first<Row>()
        return json(201, toSuggestion(row!), cors)
      }

      return json(405, { error: 'method not allowed' }, cors)
    } catch (err) {
      if (err instanceof BadRequest) return json(400, { error: err.message }, cors)
      return json(500, { error: 'storage failed' }, cors)
    }
  },
}
