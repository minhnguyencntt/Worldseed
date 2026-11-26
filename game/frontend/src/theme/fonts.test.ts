import { describe, expect, it } from 'vitest';
import { fonts } from './fonts';

describe('fonts exports Press Start 2P and VT323', () => {
  it('exports Press Start 2P and VT323 as the only font families', () => {
    expect(Object.keys(fonts)).toEqual(['display', 'body']);
    expect(fonts.display.split(',')[0].trim()).toBe("'Press Start 2P'");
    expect(fonts.body.split(',')[0].trim()).toBe("'VT323'");
  });
});
