/**
 * Tests the code-map guard in throwaway workspaces built from the same map
 * definition as the real generator: a complete fixture must pass, a changed
 * map must be stale, a new app source must be uncovered, and a map entry
 * without a source file must be extra.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { extensionsFor, MAP_DEFINITION } from './code-map-definition.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CODE_MAP = join(HERE, 'code-map.mjs');
const roots = [];

const SAMPLE = {
  '.ts': '/** Sample. */\nexport const sample = 1;\n',
  '.tsx': '/** Sample. */\nexport const sample = 1;\n',
  '.js': '/** Sample. */\nexport const sample = 1;\n',
  '.mjs': '/** Sample. */\nexport const sample = 1;\n',
  '.css': '/* Sample. */\n',
  '.glsl': '// Sample.\n',
  '.wgsl': '// Sample.\n',
  '.vert': '// Sample.\n',
  '.frag': '// Sample.\n',
  '.gd': '## Sample.\nextends Node\n',
  '.gdshader': '// Sample.\nshader_type spatial;\n',
  '.tscn': '; Sample.\n',
  '.tres': '; Sample.\n',
  '.html': '<!doctype html>\n<title>Sample</title>\n',
  '.sql': '-- Sample.\n',
};

function fixtureFiles() {
  const files = new Map();
  for (const map of MAP_DEFINITION.maps) {
    for (const root of map.roots) {
      if (root.files) {
        for (const file of root.files) files.set(file, SAMPLE[extname(file)]);
        continue;
      }
      for (const ext of extensionsFor(root)) {
        files.set(join(root.dir, `sample-${ext.slice(1)}${ext}`), SAMPLE[ext]);
      }
    }
  }
  return files;
}

function write(root, file, source) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, source);
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'pl-code-map-'));
  roots.push(root);
  for (const [file, source] of fixtureFiles()) write(root, file, source);
  mkdirSync(join(root, 'docs'), { recursive: true });
  return root;
}

function run(root, args = []) {
  return spawnSync(process.execPath, [CODE_MAP, ...args], {
    cwd: root,
    encoding: 'utf8',
  });
}

function generate(root) {
  const result = run(root);
  assert.equal(result.status, 0, result.stderr);
  return result;
}

after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

test('the definition keeps the source extensions the maps rely on', () => {
  const all = new Set(Object.values(MAP_DEFINITION.extensionSets).flat());
  for (const ext of ['.ts', '.tsx', '.gd', '.gdshader', '.tscn', '.tres', '.sql', '.html']) {
    assert.ok(all.has(ext), `missing ${ext}`);
  }
});

test('an unknown extension set fails at the definition boundary', () => {
  assert.throws(() => extensionsFor({ extensionSet: 'missing' }), /unknown extension set/);
});

test('a complete fixture passes the check', () => {
  const root = fixture();
  generate(root);
  const expected = fixtureFiles().size;
  const result = run(root, ['--check']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, new RegExp(`coverage: ${expected}/${expected}`));
});

test('generation is byte-for-byte idempotent', () => {
  const root = fixture();
  generate(root);
  const maps = MAP_DEFINITION.maps.map(({ output }) => readFileSync(join(root, output), 'utf8'));
  generate(root);
  const again = MAP_DEFINITION.maps.map(({ output }) => readFileSync(join(root, output), 'utf8'));
  assert.deepEqual(again, maps);
});

test('a changed map is reported as stale and left untouched', () => {
  const root = fixture();
  generate(root);
  const path = join(root, 'docs/support-map.md');
  appendFileSync(path, '\n<!-- changed -->\n');
  const before = readFileSync(path, 'utf8');
  const result = run(root, ['--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /support-map\.md is stale/);
  assert.equal(readFileSync(path, 'utf8'), before);
});

test('a missing map is reported as stale', () => {
  const root = fixture();
  generate(root);
  rmSync(join(root, 'docs/support-map.md'));
  const result = run(root, ['--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /support-map\.md is stale/);
});

test('a new app source is reported as uncovered', () => {
  const root = fixture();
  generate(root);
  write(root, 'apps/experiments/src/extra.ts', '/** Extra. */\nexport const extra = 1;\n');
  const result = run(root, ['--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /first-party source files are not mapped/);
  assert.match(result.stderr, /apps\/experiments\/src\/extra\.ts/);
});

test('a map path without a source file is reported as extra', () => {
  const root = fixture();
  generate(root);
  appendFileSync(
    join(root, 'docs/support-map.md'),
    '\n- `apps/client/src/ghost.ts` — Ghost entry.\n',
  );
  const result = run(root, ['--check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /mapped paths are not in the first-party source scan/);
  assert.match(result.stderr, /apps\/client\/src\/ghost\.ts/);
});

test('a map is ordered by its path, not by the platform separator', () => {
  // `cavity/aperture.ts` sorts before `cavityBowl.ts` because `/` is below
  // `B`; on Windows a native `\` sits above the letters, so a map sorted on
  // native paths came out in the other order there and the Linux check called
  // the same map stale. The map sorts the written path on every machine.
  const root = fixture();
  write(root, 'apps/client/src/renderers/cavity/aperture.ts', SAMPLE['.ts']);
  write(root, 'apps/client/src/renderers/cavityBowl.ts', SAMPLE['.ts']);
  generate(root);
  const text = readFileSync(join(root, MAP_DEFINITION.maps[0].output), 'utf8');
  const directory = text.indexOf('- `apps/client/src/renderers/cavity/aperture.ts`');
  const sibling = text.indexOf('- `apps/client/src/renderers/cavityBowl.ts`');
  assert.notEqual(directory, -1, 'the subdirectory file is missing from the map');
  assert.notEqual(sibling, -1, 'the sibling file is missing from the map');
  assert.ok(directory < sibling, 'the map put the sibling before its directory');
});
