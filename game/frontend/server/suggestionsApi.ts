import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import {
  openSuggestionsStore,
  SUGGESTION_ACTIONS,
  type SuggestionInput,
  type SuggestionsStore,
} from './suggestionsStore'

export { SUGGESTION_ACTIONS }
export const SUGGESTIONS_PATH = '/api/suggestions'
export const MAX_PROMPT_LENGTH = 500
const MAX_BODY_BYTES = 16 * 1024
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export interface SuggestionsApiOptions {
  /** Database file. Defaults to WORLDSEED_DB_PATH or game/data/worldseed.db in the main checkout. */
  dbPath?: string
}

type Next = () => void
export type SuggestionsHandler = (req: IncomingMessage, res: ServerResponse, next: Next) => void

class BadRequest extends Error {}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new BadRequest('body too large'))
        req.resume()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function checkId(value: unknown, field: string): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    throw new BadRequest(`${field} must be 1-64 letters, digits, "_" or "-"`)
  }
  return value
}

/** An object id may be empty: the idea is then about the whole screen. */
function checkObjectId(value: unknown): string {
  if (value === undefined) return ''
  if (typeof value === 'string' && value === '') return value
  return checkId(value, 'objectId')
}

function parseSuggestion(text: string): SuggestionInput {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new BadRequest('body must be valid JSON')
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new BadRequest('body must be a JSON object')
  }
  const body = json as Record<string, unknown>
  const screen = checkId(body.screen, 'screen')
  const roomId = checkId(body.roomId, 'roomId')
  const objectId = checkObjectId(body.objectId)
  if (typeof body.action !== 'string' || !(SUGGESTION_ACTIONS as readonly string[]).includes(body.action)) {
    throw new BadRequest(`action must be one of ${SUGGESTION_ACTIONS.join(', ')}`)
  }
  if (typeof body.prompt !== 'string' || body.prompt.length === 0 || body.prompt.length > MAX_PROMPT_LENGTH) {
    throw new BadRequest(`prompt must be 1-${MAX_PROMPT_LENGTH} characters`)
  }
  return { screen, roomId, objectId, action: body.action, prompt: body.prompt }
}

/**
 * Request handler for POST and GET on /api/suggestions. Other URLs and methods go to `next`.
 * The database is opened on the first request, so a server that never receives one creates no file.
 */
export function createSuggestionsHandler(options: SuggestionsApiOptions = {}): SuggestionsHandler {
  let store: SuggestionsStore | undefined
  const getStore = () => (store ??= openSuggestionsStore(options.dbPath))

  return (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== SUGGESTIONS_PATH) return next()

    if (req.method === 'GET') {
      try {
        const roomId = checkId(url.searchParams.get('roomId'), 'roomId')
        const objectId = checkObjectId(url.searchParams.get('objectId') ?? undefined)
        const screenParam = url.searchParams.get('screen')
        const screen = screenParam === null ? undefined : checkId(screenParam, 'screen')
        sendJson(res, 200, getStore().list(roomId, objectId, screen))
      } catch (err) {
        if (err instanceof BadRequest) return sendJson(res, 400, { error: err.message })
        sendJson(res, 500, { error: 'storage failed' })
      }
      return
    }

    if (req.method === 'POST') {
      readBody(req)
        .then((text) => {
          const input = parseSuggestion(text)
          sendJson(res, 201, getStore().add(input))
        })
        .catch((err: unknown) => {
          if (err instanceof BadRequest) return sendJson(res, 400, { error: err.message })
          sendJson(res, 500, { error: 'storage failed' })
        })
      return
    }

    next()
  }
}

/** Vite plugin serving the suggestions API on both the dev server and the preview server. */
export function suggestionsApiPlugin(options: SuggestionsApiOptions = {}): Plugin {
  return {
    name: 'worldseed-suggestions-api',
    configureServer(server) {
      server.middlewares.use(createSuggestionsHandler(options))
    },
    configurePreviewServer(server) {
      server.middlewares.use(createSuggestionsHandler(options))
    },
  }
}
