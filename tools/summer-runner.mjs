#!/usr/bin/env node
// Runs one of the headless GDScript proof runners with the engine on this
// machine. The caller passes a path under summer/, e.g.
//   node tools/summer-runner.mjs tests/growth_authority_runner.gd

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const runner = process.argv[2];
const expected = process.argv[3] || '';
if (!runner) {
  console.error('summer runner: pass a path under summer/, e.g. tests/growth_authority_runner.gd');
  process.exit(1);
}
const root = process.cwd();
const project = path.join(root, 'summer');
const engine =
  process.env.SUMMER_ENGINE ||
  process.env.SUM ||
  path.join(process.env.LOCALAPPDATA || '', 'SummerEngine', 'current', 'Summer.exe');
if (!fs.existsSync(engine)) {
  console.error(`summer runner: Summer engine not found at ${engine}`);
  process.exit(1);
}
const imported = spawnSync(engine, ['--headless', '--path', project, '--import'], {
  cwd: root,
  encoding: 'utf8',
  timeout: 120_000,
  windowsHide: true,
});
if (imported.status !== 0) {
  console.error(imported.stdout || '');
  console.error(imported.stderr || '');
  process.exit(imported.status || 1);
}
const run = spawnSync(
  engine,
  ['--headless', '--path', project, '--script', `res://${runner.replace(/^summer\//, '')}`],
  { cwd: root, encoding: 'utf8', timeout: 120_000, windowsHide: true },
);
process.stdout.write(run.stdout || '');
process.stderr.write(run.stderr || '');
if (run.error) {
  console.error(`summer runner: ${run.error.message}`);
  process.exit(1);
}
if (run.status !== 0) {
  console.error(`summer runner: engine exited ${run.status ?? 'without a status'}`);
  process.exit(run.status ?? 1);
}
if (expected && !(run.stdout || '').includes(expected)) {
  console.error(`summer runner: missing success marker ${expected}`);
  process.exit(1);
}
process.exit(0);
