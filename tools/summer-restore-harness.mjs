#!/usr/bin/env node
// Runs the real seeded-save path in Local Play: the project fixture supplies a
// saved_world, the authority load_save()s it, finish_restore()s it, recreates
// one state group per plant, then exercises leave -> reclaim against those
// groups. It also checks that the tick does not add free height to the seed.
//
//   bun tools/summer-restore-harness.mjs   (or node ...)
//
// The local save store is in memory, so this proves the restore path and group
// recreation, not a host restart. A hosted restart remains a separate check.

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const project = path.join(root, 'summer');
const fixtureSource = path.join(project, 'tests', 'fixtures', 'grove_seed.json');
const projectFixture = path.join(project, '.summer', 'test-users.json');
const localFixture = path.join(project, '.summer', 'local', 'play', 'fixture.json');
const backupSuffix = `.restore-harness-${process.pid}.bak`;
const engine =
  process.env.SUMMER_ENGINE ||
  process.env.SUM ||
  path.join(process.env.LOCALAPPDATA || '', 'SummerEngine', 'current', 'Summer.exe');

if (!fs.existsSync(engine)) {
  console.error(`restore harness: Summer engine not found at ${engine}`);
  process.exit(1);
}
if (!fs.existsSync(fixtureSource)) {
  console.error(`restore harness: missing ${fixtureSource}`);
  process.exit(1);
}

const seedBytes = fs.readFileSync(fixtureSource);
const seedText = seedBytes.toString('utf8');
const seed = JSON.parse(seedText);
const plants = Object.keys(seed.plants || {});
if (plants.length !== 2) {
  console.error(`restore harness: seed needs exactly 2 plants, got ${plants.length}`);
  process.exit(1);
}
const savedWorld = {
  revision: '7',
  saveId: 'seed-7',
  schema: seed.schema,
  sha256: crypto.createHash('sha256').update(seedBytes).digest('hex'),
  bytes: seedBytes.byteLength,
  stateSequence: '7',
  buildId: 'local-debug-build:seed',
  data: seedBytes.toString('base64'),
};
const fixture = {
  schema: 'summer.local-fixture.v1',
  fixture_id: 'plant-legacy-restore',
  fixture_version: 1,
  seed: 1,
  service_outcomes: [],
  world_definition: 'world.json',
  save_schema: seed.schema,
  save_reads: [seed.schema],
  saved_world: savedWorld,
  personas: [1, 2].map((number) => ({
    persona_id: `player-${number}`,
    display_name: `Player ${number}`,
    participant_role: 'player',
    eligible_for_outcome: true,
    session_lifetime: 'world_bound',
  })),
};

const projectBackup = projectFixture + backupSuffix;
const localBackup = localFixture + backupSuffix;
const moved = [];
function setAside(file, backup) {
  fs.rmSync(backup, { force: true });
  if (fs.existsSync(file)) fs.renameSync(file, backup);
  moved.push([file, backup]);
}
function putBack(file, backup) {
  if (fs.existsSync(backup)) {
    fs.rmSync(file, { force: true });
    fs.renameSync(backup, file);
  } else {
    fs.rmSync(file, { force: true });
  }
}
function cleanup() {
  for (const [file, backup] of moved) putBack(file, backup);
  moved.length = 0;
}

try {
  fs.mkdirSync(path.dirname(projectFixture), { recursive: true });
  fs.mkdirSync(path.dirname(localFixture), { recursive: true });
  setAside(projectFixture, projectBackup);
  setAside(localFixture, localBackup);
  fs.writeFileSync(projectFixture, `${JSON.stringify(fixture, null, 2)}\n`);

  const imported = spawnSync(engine, ['--headless', '--path', project, '--import'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 120_000,
    windowsHide: true,
  });
  if (imported.status !== 0) {
    console.error('restore harness: project import failed');
    console.error(imported.stdout || '');
    console.error(imported.stderr || '');
    process.exitCode = 1;
  } else {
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
        env: {
          ...process.env,
          PL_RESTORE_HARNESS: '1',
          PL_GROW_PROBE: '',
        },
      },
    );
    const output = `${played.stdout || ''}\n${played.stderr || ''}`;
    const failures = [];
    if (played.status !== 0) failures.push(`Local Play exited ${played.status}`);
    const required = [
      /PL_GROVE_SAVE has_save=true schema=plant_legacy\.grove\.v2 plants=2 nodes=17\b/,
      /PL_GROVE_RESTORED plants=2 nodes=17 tallest=0\.90 energy=4\.00 water=0\.00 minerals=0\.00\b/,
      /PL_GROVE_GROUPS_RESTORED expected=2 active=2 unique=2 matched=2 graphs=2 graph_groups=2 progress=2 progress_groups=2\b/,
      /PL_GROVE_RESPAWN_OK .*groups=2 active=2 unique=2 same_group=true cleared=true seat=14/,
      /PL_GROVE_HARNESS_DONE/,
    ];
    for (const marker of required) {
      if (!marker.test(output)) failures.push(`missing ${marker}`);
    }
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
    const tallest = [...output.matchAll(/PLANT_LEGACY_TICK .*tallest=([0-9.]+)/g)].map((m) =>
      Number(m[1]),
    );
    if (tallest.length === 0) {
      failures.push('no PLANT_LEGACY_TICK line: free height was not checked');
    } else {
      const spread = Math.max(...tallest) - Math.min(...tallest);
      if (spread > 0.01) failures.push(`free height moved tallest by ${spread.toFixed(3)} m`);
      if (Math.abs(tallest[0] - 0.9) > 0.01) {
        failures.push(`restored tallest=${tallest[0].toFixed(2)}, expected 0.90`);
      }
    }
    if (failures.length > 0) {
      console.error('restore harness: FAIL');
      for (const failure of failures) console.error(`  - ${failure}`);
      console.error(output.split('\n').slice(-120).join('\n'));
      process.exitCode = 1;
    } else {
      console.log(
        'SUMMER_RESTORE_HARNESS_OK saved=true restore=real groups=2 respawn=one plant=one free_height=false',
      );
    }
  }
} finally {
  cleanup();
  fs.rmSync(projectBackup, { force: true });
  fs.rmSync(localBackup, { force: true });
}
