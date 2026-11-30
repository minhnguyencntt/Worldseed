// CLI entry: fit every UI kit source under src/art/ui into public/assets/ui.

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fitAllUiKit } from './fitUiKitAll';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = resolve(SCRIPT_DIR, '../src/art/ui');
const OUT_DIR = resolve(SCRIPT_DIR, '../../public/assets/ui');

const names = await fitAllUiKit(SRC_DIR, OUT_DIR);
console.log(`fitted ${names.length} UI kit assets`);
