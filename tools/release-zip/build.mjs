#!/usr/bin/env node
/**
 * Pack the built client as the zip a web store accepts.
 *
 * A store that plays a browser build unzips the archive and looks for
 * `index.html` at the top of it. Zipping the folder itself puts the game one
 * level down (`dist/index.html`), and the upload is refused with "index.html
 * must be at the root of the zip". This writes the contents instead: the first
 * entry is `index.html`, asset paths keep forward slashes, and nothing above
 * the build folder is included.
 *
 *   node tools/release-zip/build.mjs [sourceDir] [output.zip]
 *
 * Defaults: `apps/client/dist` -> `apps/client/plant-legacy-web.zip`.
 * No dependencies: Windows' `Compress-Archive -Path dist\*` writes entry names
 * with backslashes, which a Linux-side host cannot resolve into folders.
 */

import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const args = process.argv.slice(2);
const sourceDir = args[0] ?? 'apps/client/dist';
const outputPath = args[1] ?? 'apps/client/plant-legacy-web.zip';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosStamp(date) {
  const year = Math.max(date.getFullYear(), 1980);
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, date: day };
}

async function collect(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...(await collect(full)));
      continue;
    }
    if (!entry.isFile()) continue;
    const info = await stat(full);
    found.push({
      path: relative(sourceDir, full).split(sep).join('/'),
      full,
      size: info.size,
      mtime: info.mtime,
    });
  }
  return found;
}

let files;
try {
  files = (await collect(sourceDir)).sort((a, b) => a.path.localeCompare(b.path));
} catch {
  console.error(`error: ${sourceDir} is not built yet — run the client build first`);
  process.exit(1);
}

const names = new Set(files.map((file) => file.path));
if (!names.has('index.html')) {
  const topLevel = new Set(files.map((file) => file.path.split('/')[0]));
  const onlyOneFolder = topLevel.size === 1 && !names.has('index.html');
  console.error(`error: index.html is not at the root of ${sourceDir}`);
  if (onlyOneFolder) {
    console.error(`  the build looks nested under "${[...topLevel][0]}/"`);
  }
  process.exit(1);
}

// index.html first, so a reader that stops at the first entry still lands on it.
files.sort((a, b) => (a.path === 'index.html' ? -1 : b.path === 'index.html' ? 1 : 0));

const locals = [];
const centrals = [];
let offset = 0;

for (const file of files) {
  const content = await readFile(file.full);
  const name = Buffer.from(file.path, 'utf8');
  const deflated = deflateRawSync(content, { level: 9 });
  const stored = deflated.length >= content.length;
  const payload = stored ? content : deflated;
  const { time, date } = dosStamp(file.mtime);
  const crc = crc32(content);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x0800, 6);
  local.writeUInt16LE(stored ? 0 : 8, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(date, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);

  locals.push(local, name, payload);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(stored ? 0 : 8, 10);
  central.writeUInt16LE(time, 12);
  central.writeUInt16LE(date, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE((0o644 << 16) >>> 0, 38);
  central.writeUInt32LE(offset, 42);
  centrals.push(central, name);

  offset += local.length + name.length + payload.length;
}

const centralDirectory = Buffer.concat(centrals);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralDirectory.length, 12);
end.writeUInt32LE(offset, 16);
end.writeUInt16LE(0, 20);

const archive = Buffer.concat([...locals, centralDirectory, end]);
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, archive);

const totalUncompressed = files.reduce((sum, file) => sum + file.size, 0);
console.log(
  `release-zip: ${files.length} files, ${(totalUncompressed / 1024 / 1024).toFixed(2)} MB`,
);
for (const file of files) console.log(`  ${file.path} ${file.size}`);
console.log(`release-zip: ${outputPath} ${archive.length} B`);
console.log(`  sha256 ${createHash('sha256').update(archive).digest('hex')}`);
