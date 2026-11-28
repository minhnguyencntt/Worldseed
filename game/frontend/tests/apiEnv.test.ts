import { describe, it, expect, expectTypeOf } from 'vitest';

describe('import.meta.env typing', () => {
  it('types import.meta.env', () => {
    expectTypeOf(import.meta.env.MODE).toBeString();
    expectTypeOf(import.meta.env.DEV).toBeBoolean();
    expect(typeof import.meta.env.MODE).toBe('string');
  });
});
