#!/usr/bin/env node
// Generates the code map docs from the files' own header comments.
//
// The map exists so "what does this file do?" has an answer for every file in
// the game, not only the ones a reader happens to open. The browser client is
// the reference; the Summer port's map is generated the same way. A file with
// no header gets its first export or a directory hint instead of a guess.
//
// Roots, extensions and outputs live in code-map-definition.mjs. Coverage scans
// the same table and fails if a source file is missing from the maps, or if a
// map names a file the scan cannot find.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extensionsFor, MAP_DEFINITION, rootPrefix } from './code-map-definition.mjs';

const ROOT = process.cwd();
const CHECK = process.argv.includes('--check');

function walk(dir, extensions, out = [], excludedDirs = [], excludedPaths = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      const rel = path.slice(ROOT.length + 1).replace(/\\/g, '/');
      if (
        ['node_modules', '.git', '.godot', '.summer', ...excludedDirs].includes(name) ||
        excludedPaths.some((excluded) => rel === excluded || rel.startsWith(`${excluded}/`))
      ) {
        continue;
      }
      walk(path, extensions, out, excludedDirs, excludedPaths);
    } else if (extensions.some((ext) => name.endsWith(ext))) {
      out.push(path);
    }
  }
  return out;
}

// Import/extends lines may precede a header comment; other statements may not,
// or a test-body comment would be mistaken for the file's own description.
const PRELUDE =
  /^(?:import\b|export\b.*\bfrom\b|['"]use strict['"];?|#!|extends\b|class_name\b|@tool\b|package\b|using\b|from\s+\S+\s+import\b|shader_type\b|render_mode\b)/;

function headerText(source) {
  const lines = source.split(/\r?\n/);
  const head = lines.slice(0, 60);
  const text = [];
  let inBlock = false;
  for (const line of head) {
    const trimmed = line.trim();
    if (!inBlock && trimmed.startsWith('/**')) {
      inBlock = true;
      text.push(
        trimmed
          .replace(/^\/\*\*/, '')
          .replace(/\*\/$/, '')
          .trim(),
      );
      if (trimmed.endsWith('*/')) break;
      continue;
    }
    if (inBlock) {
      if (trimmed.endsWith('*/')) {
        text.push(trimmed.replace(/\*\/$/, '').trim());
        break;
      }
      text.push(trimmed.replace(/^\*/, '').trim());
      continue;
    }
    if (trimmed.startsWith('///')) continue; // reference directives are not prose
    if (trimmed.startsWith('//')) {
      text.push(trimmed.replace(/^\/\//, '').trim());
      continue;
    }
    if (trimmed.startsWith('--')) {
      text.push(trimmed.replace(/^--/, '').trim());
      continue;
    }
    if (trimmed.startsWith('##')) {
      text.push(trimmed.replace(/^##/, '').trim());
      continue;
    }
    if (trimmed && !PRELUDE.test(trimmed)) break;
  }
  const joined = text
    .join(' ')
    .replace(/\s+/g, ' ')
    .replace(/^\s*@plant-legacy\/[a-z0-9-]+\s*-\s*/i, '')
    .replace(/^(File:|Module:)\s*/i, '')
    .trim();
  if (!joined) return '';
  const first = joined.split(/(?<=\.)\s/)[0];
  return first.length > 220 ? `${first.slice(0, 217)}…` : first;
}

function firstSymbol(source, filePath) {
  const base = filePath.split(/[/\\]/).pop();
  if (/\.test\.(ts|tsx|js|mjs)$/.test(base)) {
    return `Tests \`${base.replace(/\.test\.(ts|tsx|js|mjs)$/, '')}\``;
  }
  if (/\.d\.ts$/.test(base)) return 'Type declarations.';
  if (/(^|\/)generated\//.test(filePath)) return 'Generated config mirror; do not edit by hand.';
  if (base.endsWith('.css')) return 'Stylesheet.';
  if (/\.(glsl|wgsl|vert|frag|gdshader)$/.test(base)) return 'Shader.';
  if (base.endsWith('.tscn')) return 'Scene.';
  if (base.endsWith('.tres')) return 'Resource.';
  if (base.endsWith('.html')) {
    const title = source.match(/<title>\s*([^<]+?)\s*<\/title>/i)?.[1];
    return title ? `HTML entry point (${title}).` : 'HTML entry point.';
  }
  const match = source.match(
    /export\s+(?:async\s+)?(?:function|class|const|interface|type)\s+([A-Za-z0-9_]+)/,
  );
  if (match) return `exports ${match[1]}`;
  const cls = source.match(/^class\s+([A-Za-z0-9_]+)/m);
  if (cls) return `defines ${cls[1]}`;
  const fn = source.match(/^(?:static\s+)?func\s+([A-Za-z0-9_]+)/m);
  if (fn) return `defines ${fn[1]}`;
  return 'no header or export';
}

function summarise(path) {
  const source = readFileSync(path, 'utf8');
  return headerText(source) || firstSymbol(source, path);
}

function sectionFor(rel, prefix) {
  const rest = rel.slice(prefix.length).replace(/^[/\\]/, '');
  const parts = rest.split(/[/\\]/);
  return parts.length > 1 ? parts[0] : '(root)';
}

function generate(definition) {
  const lines = [`# ${definition.title}`, '', definition.note, ''];
  let total = 0;
  for (const root of definition.roots) {
    // Sorted as the written path, with `/` separators: Windows `\` sorts above
    // the letters and a POSIX `/` below them, so a map sorted on native paths
    // ordered `cavity/` and `cavityBowl.ts` differently per OS and the other
    // machine's check called the same map stale.
    const files = (
      root.files
        ? root.files.slice()
        : walk(
            join(ROOT, root.dir),
            extensionsFor(root),
            [],
            root.exclude || [],
            MAP_DEFINITION.generatedPaths,
          ).map((file) => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
    ).sort();
    total += files.length;
    const prefix = rootPrefix(root);
    lines.push(`## ${root.label} (${files.length} files)`, '');
    const groups = new Map();
    for (const rel of files) {
      const key = sectionFor(rel, prefix);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(rel);
    }
    const ordered = [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    for (const [group, paths] of ordered) {
      lines.push(`### ${prefix}${group === '(root)' ? '' : `${group}/`}`, '');
      for (const rel of paths) {
        lines.push(`- \`${rel}\` — ${summarise(join(ROOT, rel))}`);
      }
      lines.push('');
    }
  }
  lines.push(`*${total} files. Generated by \`tools/code-map.mjs\`.*`, '');
  return { text: lines.join('\n'), total };
}

const generated = MAP_DEFINITION.maps.map((definition) => ({
  definition,
  ...generate(definition),
}));

// The map must cover every first-party program source file. Scanning the same
// extension union as the table catches a new file kind (a shader, an HTML
// entry) before it silently disappears, and the two-way comparison catches a
// map entry that no longer has a source file behind it.
const coverageExtensions = [...new Set(Object.values(MAP_DEFINITION.extensionSets).flat())];
const outputs = generated.map(({ definition, text }) => ({
  path: definition.output,
  text,
}));
const existingTexts = CHECK
  ? outputs.map(({ path }) => {
      try {
        return readFileSync(join(ROOT, path), 'utf8');
      } catch {
        return null; // Missing is stale, not a source-coverage failure.
      }
    })
  : null;
const mapTexts = CHECK
  ? outputs.map(({ text }, index) => existingTexts[index] ?? text)
  : outputs.map(({ text }) => text);
const mapped = new Set();
for (const text of mapTexts) {
  for (const match of text.matchAll(/^- `([^`]+)` — /gm)) mapped.add(match[1]);
}
const sourceFiles = [
  ...new Set(
    MAP_DEFINITION.coverageRoots.flatMap((dir) =>
      walk(
        join(ROOT, dir),
        coverageExtensions,
        [],
        ['abyssal-garden-reference', 'fixtures'],
        MAP_DEFINITION.generatedPaths,
      ),
    ),
  ),
];
const sourcePaths = sourceFiles
  .map((file) => file.slice(ROOT.length + 1).replace(/\\/g, '/'))
  .sort();
const sourceSet = new Set(sourcePaths);
const mappedPaths = [...mapped].sort();
const uncovered = sourcePaths.filter((file) => !mapped.has(file));
const extra = mappedPaths.filter((file) => !sourceSet.has(file));

if (uncovered.length > 0 || extra.length > 0) {
  if (uncovered.length > 0) {
    console.error('code map: first-party source files are not mapped:');
    for (const file of uncovered) console.error(`  ${file}`);
  }
  if (extra.length > 0) {
    console.error('code map: mapped paths are not in the first-party source scan:');
    for (const file of extra) console.error(`  ${file}`);
  }
  console.error('Add the root/extension to MAP_DEFINITION before regenerating.');
  process.exitCode = 1;
} else {
  let stale = 0;
  for (const [index, { path, text }] of outputs.entries()) {
    if (CHECK) {
      const current = existingTexts[index];
      if (current === null || current.replaceAll('\r\n', '\n') !== text.replaceAll('\r\n', '\n')) {
        console.error(`code map: ${path} is stale; run node tools/code-map.mjs`);
        stale++;
      }
    } else {
      writeFileSync(join(ROOT, path), text);
    }
  }
  if (stale > 0) process.exitCode = 1;
  for (const { definition, total } of generated) {
    console.log(`${definition.output}: ${total} files`);
  }
  console.log(`coverage: ${mappedPaths.length}/${sourcePaths.length} first-party source files`);
}
