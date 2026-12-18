#!/usr/bin/env bun
/**
 * The pages read public/suspensions.json when the API cannot be reached. That file is not in the
 * repository, because on the live site it holds real reports. This puts the fictional samples there
 * when the file is missing, so a fresh clone has something to show.
 */
import { copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const target = join(root, 'public/suspensions.json');
if (!existsSync(target)) {
  copyFileSync(join(root, 'sample-data/suspensions.json'), target);
  console.log('[snapshot] No public/suspensions.json found. Copied the fictional samples into place.');
}
