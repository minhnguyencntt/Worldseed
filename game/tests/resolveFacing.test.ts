import { describe, it, expect } from 'vitest';
import { resolveFacing } from '../src/engine/characterAnimation';

describe('resolveFacing', () => {
  it('faces left when walking left', () => { expect(resolveFacing(200, 120, 'right')).toBe('left'); });
  it('faces right when walking right', () => { expect(resolveFacing(200, 280, 'left')).toBe('right'); });
  it('keeps previous facing when x is unchanged', () => {
    expect(resolveFacing(200, 200, 'left')).toBe('left');
    expect(resolveFacing(200, 200, 'right')).toBe('right');
  });
});
