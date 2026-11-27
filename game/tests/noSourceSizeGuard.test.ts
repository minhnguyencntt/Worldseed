import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Read-only check over repo paths. Only fs.existsSync is used; nothing is written or run.
const GUARD_MODULE = fileURLToPath(new URL('../frontend/src/lib/sourceSize.ts', import.meta.url));
const GUARD_TEST = fileURLToPath(new URL('./sourceSize.test.ts', import.meta.url));

describe('no line-count guard', () => {
  it('no source-size guard remains', () => {
    // Given the guard module path and the guard test path, both relative to this file
    // When each path is checked on disk
    const moduleExists = existsSync(GUARD_MODULE);
    const testExists = existsSync(GUARD_TEST);
    // Then neither the guard module nor its test file exists
    expect(moduleExists).toBe(false);
    expect(testExists).toBe(false);
  });
});
