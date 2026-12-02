/** Tests the locked-write guardrail. */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkLockedWrites, findDirectWrites } from './check.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('findDirectWrites', () => {
  it('flags a purse or pouch assignment, including its compound forms', () => {
    const writes = findDirectWrites(
      [
        'player.spores = 10;',
        'player.spores += 3;',
        'player.spores ??= 5;',
        'player.spores **= 2;',
        'player.spores++;',
        'inventory.slots[2] = { itemId: "seed", count: 1 };',
        'player.inventory.slots = next;',
        'slots[0] = null;',
      ].join('\n'),
    );
    assert.deepEqual(
      writes.map((write) => write.line),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
  });

  it('flags an assignment whose receiver and operator are split across lines', () => {
    const [write] = findDirectWrites('const before = 1;\nplayer.spores\n  = 10;');
    assert.equal(write.line, 2);
  });

  it('does not flag reads, comparisons or a mention in prose', () => {
    const writes = findDirectWrites(
      [
        'if (player.spores === 0) return;',
        'const balance = player.spores;',
        'const next = player.spores == null ? 0 : player.spores;',
        '// a dead helper once did player.spores = 0 here',
        'const copy = "player.spores = 1";',
        'const pattern = /player\\.spores = 0/;',
      ].join('\n'),
    );
    assert.deepEqual(writes, []);
  });

  it('names the file and line so a finding can be found', () => {
    const [write] = findDirectWrites('\n\nplayer.spores = 1;', 'apps/server/src/ops/new.ts');
    assert.equal(write.file, 'apps/server/src/ops/new.ts');
    assert.equal(write.line, 3);
  });
});

describe('checkLockedWrites', () => {
  it('passes the real server tree, with the allowlisted files still writing', () => {
    const result = checkLockedWrites();
    assert.deepEqual(result.errors, []);
    assert.ok(result.writes.length > 0, 'the scan should find the live adoption writes');
    assert.ok(result.files > 60, 'the scan should cover the server source');
  });

  it('rejects a direct write in a file nobody listed', () => {
    const result = checkLockedWrites({
      files: new Map([
        ['apps/server/src/main.ts', 'player.spores = state.spores;'],
        ['apps/server/src/ops/newHelper.ts', 'player.spores = 99;'],
      ]),
    });
    assert.match(result.errors.join('\n'), /ops\/newHelper\.ts:1: player\.spores = 99/);
    assert.match(result.errors.join('\n'), /PlayerStateStore\.mutate/);
  });

  it('rejects an allowlist entry that no longer matches anything', () => {
    const result = checkLockedWrites({
      files: new Map([['apps/server/src/main.ts', 'player.spores = 1;']]),
      allowed: new Map([
        ['apps/server/src/main.ts', { count: 1, reason: 'adoption' }],
        ['apps/server/src/ops/ghost.ts', { count: 1, reason: 'gone' }],
      ]),
    });
    assert.match(result.errors.join('\n'), /ghost\.ts.*stale entry/);
  });

  it('rejects a new direct write in a file whose count is already pinned', () => {
    const result = checkLockedWrites({
      files: new Map([
        ['apps/server/src/main.ts', 'player.spores = state.spores;\nplayer.spores = 99;'],
      ]),
      allowed: new Map([['apps/server/src/main.ts', { count: 1, reason: 'adoption' }]]),
    });
    assert.match(result.errors.join('\n'), /main\.ts has 2 direct pouch or purse write\(s\)/);
    assert.match(result.errors.join('\n'), /pins 1/);
  });

  it('rejects a file that lost one of its pinned writes', () => {
    const result = checkLockedWrites({
      files: new Map([['apps/server/src/main.ts', 'player.spores = state.spores;']]),
      allowed: new Map([['apps/server/src/main.ts', { count: 3, reason: 'adoption' }]]),
    });
    assert.match(result.errors.join('\n'), /main\.ts has 1 direct pouch or purse write\(s\)/);
  });
});

describe('check.mjs CLI', () => {
  it('exits 0 and reports the scanned writes', () => {
    const run = spawnSync(process.execPath, [path.join(here, 'check.mjs')], {
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.match(run.stdout, /every direct pouch or purse write is in an allowlisted file/);
  });
});
