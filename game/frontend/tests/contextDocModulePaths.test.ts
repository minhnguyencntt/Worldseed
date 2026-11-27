import { describe, expect, it } from 'vitest';
import { REQUIRED_MODULE_PATHS } from '../src/lib/contextDoc';

describe('contextDocModulePaths', () => {
  it('does not require the deleted source-size guard module in the context-doc module list', () => {
    // Given the context-doc required module path list
    // When it is read directly
    // Then it does not name game/frontend/src/lib/sourceSize.ts
    expect(REQUIRED_MODULE_PATHS).not.toContain('game/frontend/src/lib/sourceSize.ts');
  });
});
