import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, test } from 'vitest';

// release-local runs zip.cjs inside dist/ to make the store upload. No CI job
// builds that zip, so a bestzip upgrade that changes its export (4.x is an ES
// module) would pass CI and fail only at the release cut.
const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, 'zip.cjs');
const readJson = (path) => JSON.parse(readFileSync(join(here, path), 'utf8'));
const ZIP_NAME = `${readJson('../package.json').name}-v${readJson('../public/manifest.json').version}.zip`;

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
