# Verification

Taken only from the outputs of the earlier tickets. The earlier sessions had no shell, so none of the four commands has a real exit code or a pass count on record. Nothing here is invented.

## vitest

- Command: `cd game/frontend && npx vitest run`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: no full-suite output was saved by the earlier tickets.

## tsc

- Command: `cd game/frontend && npx tsc --noEmit`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: the only evidence is a run of `src/typecheck.test.ts` (1 of 1 passing), which is not the `tsc` command itself, so it is not recorded as an exit code.

## Full e2e run

- Command: `cd game/frontend && node scripts/free-port.mjs 5180 && npm run test:e2e`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: the only evidence is a run of `src/e2eSuite.test.ts`, which showed no per-spec counts and no console-error result.

## Repeat e2e run

- Command: `cd game/frontend && node scripts/free-port.mjs 5180 && npm run test:e2e`
- Exit code: not run
- Passed: not run
- Console errors: not run
- Note: no repeat run of the full suite was recorded. A separate `--repeat-each` run of five room specs is not the full suite, so it is not counted here.
