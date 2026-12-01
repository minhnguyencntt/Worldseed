import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../..')
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter(Boolean)

describe('frontend files are tracked in git', () => {
  const tracked = git('ls-files')

  it('tracks the boy colour helper and the boy measurements JSON', () => {
    expect(tracked).toContain('e2e/boy-colours.ts')
    expect(tracked).toContain('e2e/boy-measurements.json')
  })

  it('tracks every e2e spec', () => {
    const specs = readdirSync(resolve(root, 'e2e'))
      .filter((f) => f.endsWith('.spec.ts'))
      .map((f) => `e2e/${f}`)
    expect(specs.length).toBeGreaterThan(0)
    expect(tracked).toEqual(expect.arrayContaining(specs))
  })

  it('has no untracked files that are not ignored', () => {
    const untracked = git('ls-files', '--others', '--exclude-standard')
    expect(untracked).toEqual([])
  })

  it('commits no generated screenshots and ignores the screenshot directory', () => {
    const shots = tracked.filter((f) => /(^|\/)screenshots\//.test(f))
    expect(shots).toEqual([])
    const ignored = git('check-ignore', 'e2e/screenshots/room-320x568.png')
    expect(ignored).toEqual(['e2e/screenshots/room-320x568.png'])
  })

  it('tracks no png, jpg or webp under any check or screenshot output folder', () => {
    const imgs = tracked.filter(
      (f) =>
        /\.(png|jpe?g|webp)$/i.test(f) &&
        /(^|\/)(screenshots?|checks?|\.devion-shots|test-results)\//.test(f),
    )
    expect(imgs).toEqual([])
  })

  it('ignores every screenshot output path', () => {
    const paths = [
      'e2e/screenshots/start-320x568.png',
      'e2e/screenshots/flow-1920x1080.png',
      'e2e/screenshots/anim-position-390x844.png',
      '.devion-shots/check.png',
    ]
    const ignored = git('check-ignore', ...paths)
    expect(ignored).toEqual(paths)
  })

  it('has no modified source files', () => {
    const modified = git('diff', '--name-only', 'HEAD', '--', '.', ':(exclude)VERIFICATION.md')
    expect(modified).toEqual([])
  })
})
