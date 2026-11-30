#!/usr/bin/env node
/**
 * Gate the folder that becomes a Patch release.
 *
 * Everything under `apps/client/dist` is uploaded and served to players, so
 * this is the last place to catch something that should never ship: a source
 * map, a build note, a developer's home directory, an email address, or a
 * missing licence notice. It is a release gate, not a linter.
 *
 *   node tools/patch-scan/scan.mjs [dir] [--require]
 *
 * Without a build present it prints a note and exits 0, so `pnpm verify` works
 * on a fresh clone. `--require` makes a missing folder a failure, which is what
 * a publish step wants.
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

const args = process.argv.slice(2);
const requireBuild = args.includes('--require');
const root = args.find((arg) => !arg.startsWith('--')) ?? 'apps/client/dist';

const MAX_FILE_BYTES = 8 * 1024 * 1024;
const TEXT_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.json',
  '.svg',
  '.txt',
  '.md',
  '.wasm.txt',
]);

// Substantial, but not a word list: an address that could identify somebody.
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// A Windows or macOS home directory: `C:\Users\name\...` and `/Users/name/...`.
const WINDOWS_HOME = /[A-Za-z]:\\\\?Users\\\\?[^\\/"'\s]+/g;
const MAC_HOME = /\/Users\/[A-Za-z0-9._-]+\//g;
const LOCAL_FILE = /file:\/\/\//g;
// Legitimate: the client's own dev-mode detection. Counted, never failed.
const LOOPBACK = /\b(?:localhost|127\.0\.0\.1)\b/g;

const errors = [];
const warnings = [];
const files = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) {
      errors.push(`${relative(root, join(dir, entry.name))}: hidden file would ship`);
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const rel = relative(root, full).split(sep).join('/');
      if (rel === 'node_modules' || rel.startsWith('node_modules/')) {
        errors.push(`${rel}/: node_modules must never ship`);
        continue;
      }
      if (rel === 'docs' || rel.startsWith('docs/')) {
        errors.push(`${rel}/: documentation must never ship`);
        continue;
      }
      await walk(full);
      continue;
    }
    if (!entry.isFile()) {
      errors.push(`${relative(root, full)}: not a regular file`);
      continue;
    }
    const info = await stat(full);
    files.push({ path: relative(root, full).split(sep).join('/'), size: info.size });
  }
}

function scanText(label, text) {
  for (const match of text.match(EMAIL) ?? []) {
    errors.push(`${label}: email address "${match}"`);
  }
  for (const match of text.match(WINDOWS_HOME) ?? []) {
    errors.push(`${label}: absolute home path "${match}"`);
  }
  for (const match of text.match(MAC_HOME) ?? []) {
    errors.push(`${label}: absolute home path "${match}"`);
  }
  for (const match of text.match(LOCAL_FILE) ?? []) {
    errors.push(`${label}: local file URL "${match}"`);
  }
  const loopback = text.match(LOOPBACK)?.length ?? 0;
  if (loopback > 0)
    warnings.push(`${label}: ${loopback} loopback string(s) — allowed in dev-mode checks`);
}

try {
  await stat(root);
} catch {
  const message = `patch-scan: ${root} is not built yet, skipping`;
  if (requireBuild) {
    console.error(`error: ${message}`);
    process.exit(1);
  }
  console.log(message);
  process.exit(0);
}

await walk(root);

if (files.length === 0) errors.push(`${root}: the release folder is empty`);

for (const file of files) {
  if (file.path.endsWith('.map')) errors.push(`${file.path}: source map would ship`);
  if (file.size > MAX_FILE_BYTES) {
    errors.push(
      `${file.path}: ${(file.size / 1024 / 1024).toFixed(1)} MB is over the ${MAX_FILE_BYTES / 1024 / 1024} MB per-file budget`,
    );
  }
  if (file.path.endsWith('.md') && file.path !== 'THIRD-PARTY-NOTICES.md') {
    errors.push(`${file.path}: only the licence notices may ship as Markdown`);
  }
  if (!TEXT_EXTENSIONS.has(extname(file.path).toLowerCase())) continue;
  const text = await readFile(join(root, file.path), 'utf8');
  scanText(file.path, text);
}

const textNames = new Set(files.map((file) => file.path));
for (const required of ['index.html', 'THIRD-PARTY-NOTICES.md']) {
  if (!textNames.has(required)) errors.push(`${required}: required in a Patch release, missing`);
}

const total = files.reduce((sum, file) => sum + file.size, 0);
const largest = [...files].sort((a, b) => b.size - a.size).slice(0, 3);

console.log(`patch-scan: ${files.length} files, ${(total / 1024 / 1024).toFixed(2)} MB`);
console.log(
  `  largest: ${largest.map((f) => `${f.path} ${(f.size / 1024 / 1024).toFixed(2)} MB`).join(', ')}`,
);

if (warnings.length > 0) {
  console.log(`  ${warnings.length} note(s)`);
  for (const warning of warnings.slice(0, 5)) console.log(`    - ${warning}`);
}

if (errors.length > 0) {
  console.error(`patch-scan: ${errors.length} problem(s) in ${root}`);
  for (const error of errors.slice(0, 25)) console.error(`  - ${error}`);
  if (errors.length > 25) console.error(`  … and ${errors.length - 25} more`);
  process.exit(1);
}

console.log('patch-scan: clean');
