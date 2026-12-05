import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(__dirname, '../../../..')
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)

const distFiles = [
  'game/frontend/dist/index.html',
  'game/frontend/dist/assets/index-abc123.js',
  'game/frontend/dist/assets/index-abc123.css',
  'game/frontend/dist/assets/boy-idle-abc123.webp',
  'game/frontend/dist/art/shop/lantern.webp',
]

describe('build output under game/frontend/dist is not tracked', () => {
  it('lists no tracked files under game/frontend/dist', () => {
    expect(git('ls-files', 'game/frontend/dist')).toEqual([])
  })

  it('ignores files under game/frontend/dist', () => {
    const ignored = git('check-ignore', ...distFiles)
    expect(ignored).toEqual(distFiles)
  })

  it('shows no dist files in git status', () => {
    expect(git('status', '--porcelain', '--', 'game/frontend/dist')).toEqual([])
  })
})

describe('the dist ignore rule is narrow', () => {
  const sourceArt = [
    'game/frontend/public/art/hero-scene.webp',
    'game/frontend/public/art/hero-scene.prompt.txt',
    'game/frontend/src/art/start-boy.png',
    'game/frontend/src/art/start-boy.json',
  ]

  it('keeps source art tracked', () => {
    expect(git('ls-files', ...sourceArt).sort()).toEqual([...sourceArt].sort())
  })

  it('does not ignore source art', () => {
    const result = spawnSync('git', ['check-ignore', ...sourceArt], {
      cwd: repoRoot,
      encoding: 'utf8',
    })
    expect(result.stdout.trim()).toBe('')
    expect(result.status).toBe(1)
  })
})
