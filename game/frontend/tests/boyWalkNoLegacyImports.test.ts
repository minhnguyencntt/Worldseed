import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Unit test for UNIT-473 (ACT-SG13-3): a static scan of product and test source.
// The two legacy walk modules are gone, and no .ts/.tsx file under src or tests still imports them
// or the helpers that moved out of them (boyWalkTo, boyWalkUpdate, stepTowards).

const FRONTEND_ROOT = resolve(__dirname, '..');
const SCAN_DIRS = ['src', 'tests'].map((dir) => join(FRONTEND_ROOT, dir));
const DELETED_FILES = ['src/phaser/boyWalkController.ts', 'src/phaser/boyWalkScene.ts'];
const DELETED_MODULE_PATTERN = /boyWalkController|boyWalkScene/;
const REMOVED_HELPERS = ['boyWalkTo', 'boyWalkUpdate', 'stepTowards'];

// Walks a directory tree and returns every .ts or .tsx file path.
function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(path);
  }
  return found;
}

interface ImportRef {
  specifier: string;
  clause: string;
}

// Every module reference in a file: static import/export-from clauses, dynamic import(), require() and vi.mock() paths.
function importRefs(source: string): ImportRef[] {
  const refs: ImportRef[] = [];
  const staticImport = /\b(?:import|export)\s+(?:type\s+)?([^;'"]*?)\s*from\s*['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(staticImport)) refs.push({ clause: m[1], specifier: m[2] });
  const bare = /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)|\bvi\.mock\(\s*['"]([^'"]+)['"]/g;
  for (const m of source.matchAll(bare)) refs.push({ clause: '', specifier: m[1] ?? m[2] });
  return refs;
}

// Returns a description of each import in the file that names a deleted module or a removed helper.
function legacyImportsIn(source: string): string[] {
  const hits: string[] = [];
  for (const { clause, specifier } of importRefs(source)) {
    if (DELETED_MODULE_PATTERN.test(specifier)) hits.push(`module '${specifier}'`);
    for (const helper of REMOVED_HELPERS) {
      if (new RegExp(`\\b${helper}\\b`).test(clause)) hits.push(`helper '${helper}' in import from '${specifier}'`);
    }
  }
  return hits;
}

describe('no module imports the deleted walk modules or removed helpers', () => {
  it('Given src and tests, When every .ts/.tsx file is scanned, Then none imports boyWalkController, boyWalkScene, boyWalkTo, boyWalkUpdate or stepTowards', () => {
    // Scenario: Given every product and test source file, When its imports are read, Then no import names a deleted module or a removed helper.
    const offenders: Record<string, string[]> = {};
    for (const dir of SCAN_DIRS) {
      for (const file of sourceFiles(dir)) {
        const hits = legacyImportsIn(readFileSync(file, 'utf8'));
        if (hits.length > 0) offenders[file.slice(FRONTEND_ROOT.length + 1)] = hits;
      }
    }
    expect(offenders).toEqual({});
  });

  it('Given every product source file, When its text is scanned, Then the name createBoyWalkController appears nowhere', () => {
    // Scenario: Given the product source, When each file's text is read, Then the deleted factory name is absent.
    const offenders = sourceFiles(join(FRONTEND_ROOT, 'src')).filter((file) =>
      /createBoyWalkController/.test(readFileSync(file, 'utf8')),
    );
    expect(offenders.map((file) => file.slice(FRONTEND_ROOT.length + 1))).toEqual([]);
  });

  it('Given boyWalkController.ts and boyWalkScene.ts, When checked on disk, Then both files are absent', () => {
    // Scenario: Given the two legacy walk modules, When their paths are checked, Then neither file exists.
    for (const file of DELETED_FILES) {
      expect(existsSync(join(FRONTEND_ROOT, file)), `${file} should be deleted`).toBe(false);
    }
  });
});
