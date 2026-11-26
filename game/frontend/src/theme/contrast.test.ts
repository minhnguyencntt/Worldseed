import { describe, it, expect } from 'vitest'
import { relativeLuminance, contrastRatio } from './contrast'
import { themePairs } from './index'
import { surfaceColors } from './tokens'

type ColourPair = { id?: string; text: string; background: string }

// themePairs holds token names (e.g. 'text'), so resolve them to hex through
// surfaceColors before measuring. Plain hex pairs pass through unchanged.
function resolvePair(pair: (typeof themePairs)[number]): ColourPair {
  const tokens = surfaceColors[pair.surface] as Record<string, string>
  return { id: pair.id, text: tokens[pair.text], background: tokens[pair.background] }
}

function expectMeetsWcag(pair: ColourPair) {
  const label = pair.id ?? `${pair.text} on ${pair.background}`
  const ratio = contrastRatio(pair.text, pair.background)
  expect(ratio, `${label} contrast ${ratio.toFixed(2)}:1 must be at least 4.5:1`).toBeGreaterThanOrEqual(4.5)
}

describe('theme contrast helpers', () => {
  it('every themePairs entry reaches 4.5:1', () => {
    expect(themePairs.length).toBeGreaterThan(0)
    for (const pair of themePairs) expectMeetsWcag(resolvePair(pair))
  })

  it('relativeLuminance returns 0 for black and 1 for white', () => {
    expect(relativeLuminance('#000000')).toBe(0)
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 6)
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 6)
  })

  it('fails for a fixture pair below 4.5:1', () => {
    const fixture = { text: '#777777', background: '#888888' }
    expect(contrastRatio(fixture.text, fixture.background)).toBeLessThan(4.5)
    expect(() => expectMeetsWcag(fixture)).toThrow()
  })
})
