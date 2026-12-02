// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(here, '..', '..', '..')
const nvmrcPath = join(repoRoot, '.nvmrc')
const servicePath = join(repoRoot, 'scripts', 'service.sh')
const pkgPath = join(here, '..', 'package.json')

function pinned(): string {
  return readFileSync(nvmrcPath, 'utf8').trim()
}
function bare(version: string): string {
  return version.replace(/^v/, '')
}

describe('pinned Node version', () => {
  it('.nvmrc names one concrete Node version', () => {
    expect(existsSync(nvmrcPath)).toBe(true)
    expect(pinned()).toMatch(/^v?\d+(\.\d+){0,2}$/)
    expect(pinned().split(/\s+/)).toHaveLength(1)
  })

  it('scripts/service.sh selects the .nvmrc version, not the newest nvm Node', () => {
    const script = readFileSync(servicePath, 'utf8')
    const usesNvmrc = script.includes('.nvmrc')
    const usesVersion = script.includes(bare(pinned()))
    expect(usesNvmrc || usesVersion).toBe(true)
    const code = script
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n')
    expect(code).not.toMatch(/sort\s+(-V|--version-sort)[^\n]*\|\s*tail/)
    expect(code).not.toMatch(/nvm\s+use\s+(node|stable|--lts)\b/)
  })

  it('package.json engines declares the pinned version', () => {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    const range: string = pkg.engines?.node
    expect(typeof range).toBe('string')
    const major = bare(pinned()).split('.')[0]
    expect(range).toContain(major)
  })

  it('the running Node matches the pinned major version', () => {
    const major = bare(pinned()).split('.')[0]
    expect(process.versions.node.split('.')[0]).toBe(major)
  })
})

describe('better-sqlite3 under the running Node', () => {
  it('opens an in-memory database and runs a query', () => {
    const db = new Database(':memory:')
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT)')
    db.prepare('INSERT INTO t (v) VALUES (?)').run('ok')
    expect(db.prepare('SELECT v FROM t').get()).toEqual({ v: 'ok' })
    db.close()
  })
})
