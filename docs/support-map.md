# Support packages and tooling, file by file

The reusable packages, first-party tools and app build/entry files that are neither the game source nor the Summer port. Descriptions come from each file's own header. Third-party reference archives, test fixtures and generated output are excluded; config data is owned by [`tunables.md`](./tunables.md).

## Input (3 files)

### packages/input/src/

- `packages/input/src/InputActionStateMachine.ts` — Input action state machine.
- `packages/input/src/InputBus.ts` — InputBus action dispatcher.
- `packages/input/src/index.ts` — Input action abstraction package.

## Weather (6 files)

### packages/weather/src/

- `packages/weather/src/climateField.test.ts` — Tests the climate field against the shipped day-long climate.
- `packages/weather/src/climateField.ts` — the planetary climate field.
- `packages/weather/src/index.ts` — Deterministic weather state machine.
- `packages/weather/src/weather.ts` — WeatherSystem wrapper.
- `packages/weather/src/weatherStateMachine.test.ts` — Tests `weatherStateMachine`
- `packages/weather/src/weatherStateMachine.ts` — Weather state machine.

## Tooling (30 files)

### tools/

- `tools/code-map-definition.mjs` — One declarative definition of every first-party source root, extension set, generated map and coverage root.
- `tools/code-map.mjs` — Generates the code map docs from the files' own header comments.
- `tools/code-map.test.mjs` — Tests the code-map guard in throwaway workspaces built from the same map definition as the real generator: a complete fixture must pass, a changed map must be stale, a new app source must be uncovered, and a map entry…
- `tools/dev.mjs` — One-command local stack (O01 + C01).
- `tools/summer-aim-harness.mjs` — End-to-end growth gesture check.
- `tools/summer-restore-harness.mjs` — Runs the real seeded-save path in Local Play: the project fixture supplies a saved_world, the authority load_save()s it, finish_restore()s it, recreates one state group per plant, then exercises leave -> reclaim again…
- `tools/summer-runner.mjs` — Runs one of the headless GDScript proof runners with the engine on this machine.
- `tools/watch-server.mjs` — Content-aware dev watcher for the game server (`pnpm dev:server`).

### tools/bake-config/

- `tools/bake-config/build.mjs` — Bake the client's `/config/*` documents into the bundle.

### tools/climate-day/

- `tools/climate-day/measure.mjs` — Replay the shipped climate for whole days and report what the weather did.

### tools/config-keys/

- `tools/config-keys/check.mjs` — Dead-tunable guardrail.
- `tools/config-keys/check.test.mjs` — Tests the config-key dead-tunable guardrail.

### tools/config-validator/

- `tools/config-validator/src/cli.ts` — Validates every `config/*.json` file against the extended-1 format and bans any `rarity` field (RULE_20).

### tools/docs-check/

- `tools/docs-check/check.mjs` — Documentation guardrail.

### tools/locked-writes/

- `tools/locked-writes/check.mjs` — Locked-write guardrail.
- `tools/locked-writes/check.test.mjs` — Tests the locked-write guardrail.

### tools/palette/

- `tools/palette/build.mjs` — Renders the palette into the art bible.
- `tools/palette/oklch.mjs` — The palette tool's view of the conversion: the implementation lives in `packages/shared/src/color`, because the client needs the same numbers when it resolves the UI's role tokens at boot.
- `tools/palette/oklch.test.mjs` — Tests `oklch`

### tools/patch-scan/

- `tools/patch-scan/scan.mjs` — Gate the folder that becomes a Patch release.

### tools/release-zip/

- `tools/release-zip/build.mjs` — Pack the built client as the zip a web store accepts.

### tools/sim-bots/

- `tools/sim-bots/src/bot.ts` — One bot: connects over the real WebSocket, plays a plant, and writes down anything the server does to it that growing a plant should not do.
- `tools/sim-bots/src/policy.ts` — What a competent player does, and where they point a new part.
- `tools/sim-bots/src/report.ts` — Findings: the bot's bug report, as data.
- `tools/sim-bots/src/run.ts` — CLI: play the game as N bots and report what happened.

### tools/summer-config/

- `tools/summer-config/sync.mjs` — Mirror the gameplay configs the Summer port reads.

### tools/summer-golden/

- `tools/summer-golden/build.mjs` — Golden vectors for the Summer growth data core.

### tools/terrain-parity/

- `tools/terrain-parity/check.mjs` — Proves the drawn ground equals the ground we simulate, and says what to do when it does not.
- `tools/terrain-parity/check.test.mjs` — Tests for the parity checker itself.
- `tools/terrain-parity/lib.mjs` — Terrain parity: does the ground we draw equal the ground we simulate? The shared field (`packages/shared/src/world/terrainField.ts`) is the authority: the server grows roots against it and the client places plants on it.

## App build and entry points (4 files)

### apps/client/

- `apps/client/index.html` — HTML entry point (Plant Legacy).
- `apps/client/plant-lab.html` — HTML entry point (Plant Lab).
- `apps/client/vite.config.ts` — Vite dev-server and production-build configuration for the browser client.

### apps/server/

- `apps/server/scripts/probe-drop-counter.mjs` — Repeatable proof that the write gate's drop counter works.

*43 files. Generated by `tools/code-map.mjs`.*
