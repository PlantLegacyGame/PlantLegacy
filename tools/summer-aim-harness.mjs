#!/usr/bin/env node
// End-to-end growth gesture check. The dev-only aim probe starts from the
// client's seed view, asks the authority for the menu, chooses a row and sends
// press/drag/release input through the viewport (a touch for the radicle, mouse
// drags for the shoots). The authority still owns every price and gate. Two
// clients must reach a four-node seedling with no script errors.
//
//   node tools/summer-aim-harness.mjs

import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = process.cwd();
const project = path.join(root, 'summer');
const engine =
  process.env.SUMMER_ENGINE ||
  process.env.SUM ||
  path.join(process.env.LOCALAPPDATA || '', 'SummerEngine', 'current', 'Summer.exe');

if (!engine) {
  console.error('aim harness: no Summer engine path');
  process.exit(1);
}

const played = spawnSync(
  engine,
  [
    '--path',
    project,
    '--summer-local-play',
    '2',
    '--summer-local-play-headless',
    '--summer-local-play-timeout',
    '12',
  ],
  {
    cwd: root,
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
    env: { ...process.env, PL_AIM_PROBE: '1', PL_GROW_PROBE: '' },
  },
);
const output = `${played.stdout || ''}\n${played.stderr || ''}`;
const failures = [];
if (played.status !== 0) failures.push(`Local Play exited ${played.status}`);
const successes = [...output.matchAll(/PL_AIM_PROBE_OK nodes=(\d+)/g)].map((m) => Number(m[1]));
if (successes.length !== 2) failures.push(`aim probe successes=${successes.length}, expected 2`);
if (successes.some((nodes) => nodes !== 4))
  failures.push(`aim probe nodes=${successes.join(',')}, expected 4,4`);
for (const type of ['radicle', 'cotyledon']) {
  if (!new RegExp(`PL_GROVE_GROW .*type=${type}\\b`).test(output)) {
    failures.push(`authority did not commit a ${type}`);
  }
}
const steps = [...output.matchAll(/PL_AIM_PROBE_STEP type=(\w+) mode=(\w+)/g)].map((m) => ({
  type: m[1],
  mode: m[2],
}));
if (steps.length !== 6) failures.push(`aim steps=${steps.length}, expected 6`);
const touchRoots = steps.filter((step) => step.type === 'radicle' && step.mode === 'touch');
if (touchRoots.length !== 2) failures.push(`touch roots=${touchRoots.length}, expected 2`);
const dragShoots = steps.filter((step) => step.type === 'cotyledon' && step.mode === 'drag');
if (dragShoots.length !== 4) failures.push(`drag shoots=${dragShoots.length}, expected 4`);
const progress = [...output.matchAll(/PL_AIM_PROBE_PROGRESS radicle=([0-9.]+)/g)].map((m) =>
  Number(m[1]),
);
if (progress.length !== 2) failures.push(`progress reports=${progress.length}, expected 2`);
if (progress.some((value) => value <= 0))
  failures.push(`radicle progress=${progress.join(',')}, expected >0`);
const summary = output.match(/SUMMER_LOCAL_PLAY_RESULT (\{.*\})/);
if (!summary) {
  failures.push('missing SUMMER_LOCAL_PLAY_RESULT');
} else {
  try {
    const result = JSON.parse(summary[1]);
    if (result.ok !== true) failures.push(`Local Play ok=${result.ok}`);
    if (result.joined !== 2) failures.push(`joined=${result.joined}`);
    for (const processResult of result.processes || []) {
      if (processResult.script_errors !== 0) {
        failures.push(`${processResult.label} script_errors=${processResult.script_errors}`);
      }
    }
  } catch (error) {
    failures.push(`bad Local Play summary: ${error.message}`);
  }
}
if (failures.length > 0) {
  console.error('aim harness: FAIL');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error(output.split('\n').slice(-100).join('\n'));
  process.exit(1);
}
console.log('SUMMER_GROWTH_AIM_E2E_OK clients=2 nodes=4 radicle=true cotyledons=2 progress=true');
