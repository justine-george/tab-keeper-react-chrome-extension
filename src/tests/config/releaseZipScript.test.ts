import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';

import manifest from '../../../public/manifest.json';
import pkg from '../../../package.json';

// release-local runs scripts/zip.cjs inside dist/ to make the store upload. No
// CI job builds that zip, so a bestzip upgrade that changes its export (4.x is
// an ES module) would pass CI and fail only at the release cut.
const SCRIPT = resolve(__dirname, '../../../scripts/zip.cjs');
const ZIP_NAME = `${pkg.name}-v${manifest.version}.zip`;

let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

test('zip.cjs zips the folder it runs in, nested files included', () => {
  root = mkdtempSync(join(tmpdir(), 'release-zip-'));
  const dist = join(root, 'dist');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'manifest.json'), '{}');
  writeFileSync(join(dist, 'assets', 'app.js'), '1');

  execFileSync('node', [SCRIPT], { cwd: dist, stdio: 'pipe' });

  const entries = execFileSync('unzip', ['-Z1', join(root, ZIP_NAME)])
    .toString()
    .split('\n')
    .filter((name) => name !== '' && !name.endsWith('/'))
    .sort();
  expect(entries).toEqual(['assets/app.js', 'manifest.json']);
});
