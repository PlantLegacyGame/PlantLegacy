// One declarative definition of every first-party source root, extension set,
// generated map and coverage root. The CLI and its tests both import this file,
// so the map table is the only place a new root or extension needs to be added.

export const MAP_DEFINITION = {
  // Coverage is broader than any one map: a new app or package must be noticed
  // even if nobody remembers to add its subdirectory to a map table.
  coverageRoots: ['apps', 'packages', 'tools', 'summer'],
  // Only these generated directories are skipped; a first-party folder named
  // `build` or `dist` anywhere else stays visible to the coverage scan.
  generatedPaths: ['apps/client/dist', 'summer/build'],
  extensionSets: {
    client: ['.ts', '.tsx', '.js', '.mjs', '.css', '.glsl', '.wgsl', '.vert', '.frag'],
    server: ['.ts', '.js', '.sql'],
    shared: ['.ts', '.js'],
    summer: ['.gd', '.gdshader', '.tscn', '.tres'],
    tooling: ['.ts', '.mjs', '.js'],
    appEntry: ['.html'],
  },
  maps: [
    {
      output: 'docs/browser-client-map.md',
      title: 'Reference game source, file by file',
      note: "What every browser, server and shared source, style, shader and SQL file in the reference game does, taken from each file's own header. Grouped by directory. This is the inventory the Summer port is measured against; [`summer-module-map.md`](./summer-module-map.md) is the port's side. Binary assets and config data are not listed.",
      roots: [
        {
          label: 'Client',
          dir: 'apps/client/src',
          extensionSet: 'client',
        },
        {
          label: 'Server',
          dir: 'apps/server/src',
          extensionSet: 'server',
        },
        {
          label: 'Shared',
          dir: 'packages/shared/src',
          extensionSet: 'shared',
        },
      ],
    },
    {
      output: 'docs/summer-module-map.md',
      title: 'Summer port, file by file',
      note: 'What every Summer script, scene and resource does, from its header. The parity inventory is [`summer-parity.md`](./summer-parity.md); this page answers the smaller question of what each file owns. Generated `.godot`/`.summer` folders and the config mirror are not listed.',
      roots: [
        {
          label: 'client',
          dir: 'summer/client',
          extensionSet: 'summer',
        },
        {
          label: 'network',
          dir: 'summer/network',
          extensionSet: 'summer',
        },
        {
          label: 'tests',
          dir: 'summer/tests',
          extensionSet: 'summer',
        },
        {
          label: 'dev',
          dir: 'summer/dev',
          extensionSet: 'summer',
        },
        {
          label: 'authority',
          dir: 'summer/authority',
          extensionSet: 'summer',
        },
      ],
    },
    {
      output: 'docs/support-map.md',
      title: 'Support packages and tooling, file by file',
      note: "The reusable packages, first-party tools and app build/entry files that are neither the game source nor the Summer port. Descriptions come from each file's own header. Third-party reference archives, test fixtures and generated output are excluded; config data is owned by [`tunables.md`](./tunables.md).",
      roots: [
        {
          label: 'Input',
          dir: 'packages/input/src',
          extensionSet: 'shared',
        },
        {
          label: 'Weather',
          dir: 'packages/weather/src',
          extensionSet: 'shared',
        },
        {
          label: 'Tooling',
          dir: 'tools',
          extensionSet: 'tooling',
          exclude: ['abyssal-garden-reference', 'fixtures'],
        },
        {
          label: 'App build and entry points',
          files: [
            'apps/client/index.html',
            'apps/client/plant-lab.html',
            'apps/client/vite.config.ts',
            'apps/server/scripts/probe-drop-counter.mjs',
          ],
        },
      ],
    },
  ],
};

export function extensionsFor(root) {
  const extensions = MAP_DEFINITION.extensionSets[root.extensionSet];
  if (!extensions) {
    throw new Error(`code map: unknown extension set "${root.extensionSet}"`);
  }
  return extensions;
}

// A scanned root's grouping prefix is its directory; explicit file roots use the
// deepest directory the listed files share. Neither is a second declaration.
export function rootPrefix(root) {
  if (!root.files) return root.dir.endsWith('/') ? root.dir : `${root.dir}/`;
  const dirs = root.files.map((file) => file.split('/').slice(0, -1));
  const first = dirs[0];
  let shared = first.length;
  for (const dir of dirs.slice(1)) {
    let index = 0;
    while (index < shared && dir[index] === first[index]) index++;
    shared = index;
  }
  return shared > 0 ? `${first.slice(0, shared).join('/')}/` : '';
}
