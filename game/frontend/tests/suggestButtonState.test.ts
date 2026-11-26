import { describe, it, expect } from 'vitest';
import { deriveSuggestState } from '../src/lib/suggestButtonState';
import { roundFixture } from './fixtures/api';

describe('deriveSuggestState', () => {
  it('enables the button for an OPEN round', () => {
    const r = deriveSuggestState({ ...roundFixture, status: 'OPEN' });
    expect(r.enabled).toBe(true);
    expect(r.reason).toBeUndefined();
  });

  it('disables with No round is open when there is no round', () => {
    const r = deriveSuggestState(null);
    expect(r).toEqual({ enabled: false, reason: 'No round is open' });
  });

  it('disables with The round is closed for a CLOSED round', () => {
    const r = deriveSuggestState({ ...roundFixture, status: 'CLOSED' });
    expect(r).toEqual({ enabled: false, reason: 'The round is closed' });
  });
});
