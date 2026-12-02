# Plant Legacy

A multiplayer plant-organism simulation. One server, one world, one Postgres.
The foundation, networking gate, growth simulation, persistence, accounts,
chat, weather, day/night, world drops and the first economy slice are in place.
Current state: [`docs/current-state.md`](./docs/current-state.md); detailed evidence: [`docs/what-works-now.md`](./docs/what-works-now.md).

**Source of truth:** [`DESIGN.md`](./DESIGN.md) (Master Build Plan v5.3.2 plus
the v5.4 addendum). Every task, rule and tunable comes from there. Most v5.4
extensions are approved, not built; T56 has a partial slice. Specs are in
`DESIGN.md` Parts 2, 11 and 16 and the task index.

## Start here

- **New to the project:** [`docs/game-vision.md`](./docs/game-vision.md) for the
  feel, then the Working section of
  [`docs/what-works-now.md`](./docs/what-works-now.md).
- **Changing a system:** the task record in [`docs/tasks/`](./docs/tasks/), then
  [`CONTEXT.md`](./CONTEXT.md) for the code map, then the relevant `DESIGN.md`
  spec.
- **Deciding why something is the way it is:** [`docs/decisions.md`](./docs/decisions.md).
- **Shipping or checking it:** [`docs/deploy.md`](./docs/deploy.md),
  [`docs/checklists/`](./docs/checklists/) and `pnpm verify:ci`.

## Quick start

Requires **Node 24** (or 22.18+) and **pnpm 10**. On a fresh clone:

```sh
pnpm dev
```

That installs dependencies if needed, then starts:

- client (Vite): <http://localhost:4173>
- server: <http://127.0.0.1:8080> (`/health`, `/ready`, `/config/*`, `/ws`)

Open the client URL in **two tabs** to see the server-authoritative plants. Use
`localhost`, not `127.0.0.1`: Vite binds the IPv6 loopback on Windows.

## Checks

`pnpm verify` is the fast local gate: code map freshness, lint, baked-config
check, typecheck, config validation, config-key check, terrain parity, the Summer
config/golden/control/camera/foundation/mutation checks, docs, palette, patch
scan and tests.
`pnpm verify:ci` adds the production build; CI also runs the release-folder
scan after it. `pnpm docs:check` alone checks links, doc/config agreement and
duplicate prose.

Other useful commands: `pnpm code-map:check` (the generated maps cover every
first-party source file and are current), `pnpm bot` (headless players against a
running server; see [`tools/sim-bots`](./tools/sim-bots/README.md)), `pnpm build`
and `pnpm start`.

## Layout

```
apps/client/          Vite + Three.js client
apps/server/          HTTP + WebSocket server
packages/shared/      Types, config loader, protocol, events, ids
packages/input/       Reusable input action abstraction
packages/weather/     Weather state machine and climate field
summer/               Godot/Summer Engine port
tools/                Config, docs, palette, bake, patch and bot tooling
config/               Tunable files in extended-1 format
docs/                 Current state, reference, tasks, design reviews
ops/                  Compose, deploy and backup placeholders
```

The high-level architecture tree and interfaces are in [`CONTEXT.md`](./CONTEXT.md);
the full program-source inventory is the three maps linked in the documentation map
below (config data, CI, Docker/ops and docs have their own owners).
File names follow their area: TypeScript modules are camelCase (class-like
modules such as `InputBus.ts` are PascalCase) with `<subject>.test.ts` beside the
subject; tool directories and scripts are kebab-case with `build`/`check`/`scan`
entrypoints; Summer GDScript is snake_case with `_runner.gd` tests; config
systems are snake_case. Generated `dist`, `.godot`, `.summer` and reference
archives are not product source. Every first-party program source file is named
in those maps; their footers carry the current totals.

## Configuration

Every tunable lives in `config/<system>.json`; `value` is the default and
`range` bounds it. A file's `_meta.system` must equal its filename. The
[`docs/tunables.md`](./docs/tunables.md) index owns the file list, counts and
status; the values stay in the files.

Non-negotiables: **RULE_3** no hardcoded gameplay values, **RULE_4 / RULE_27**
the server owns state, **RULE_20** no `rarity` field, **RULE_23** account-bound
items cannot be traded, mailed or listed.

## Environment

Secrets are **only** environment variables; `.env` is never committed. See
[`.env.example`](./.env.example).

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `local` | `local`, `staging` or `production` |
| `PORT` | `8080` | Server port (overrides `config/ops.json`) |
| `HOST` | `0.0.0.0` | Bind address |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `CORS_ORIGINS` | local dev origins | Allowed browser origins for HTTP and WS |
| `CONFIG_DIR` | auto-discovered | Path to `config/` |
| `DATABASE_URL` | unset | Postgres connection; unset = DB skipped locally |
| `READINESS_REQUIRES_DB` | `true` | `/ready` returns 503 unless Postgres answers |
| `STAGING_SERVER_ORIGIN` | unset | GitHub repo variable used by the staging deploy |

The staging compose stack reads `ops/.env` (gitignored). Do not commit it.

## Deployment

The client is a static build in `apps/client/dist`, published by
`.github/workflows/deploy-staging.yml` to GitHub Pages at
<https://plantlegacygame.github.io/PlantLegacy/>. The server and Postgres run
through `docker compose -f ops/compose.yml up -d --build`; the staging API is the
local compose stack behind a Tailscale Funnel
(`https://plantlegacy-api.tail5b64b6.ts.net`), not a persistent VM.
CI and the release gate are in `.github/workflows/ci.yml`. Details:
[`docs/deploy.md`](./docs/deploy.md).

The Pages build bakes `STAGING_SERVER_ORIGIN` into the bundle as the API origin.
The Funnel origin is stable, so the repository variable and the server's
`CORS_ORIGINS` only change together when the Tailscale device is renamed.

## Documentation map

**One fact, one home.** Current state comes before history; task records are
evidence, not current specs. Link to an owner instead of copying its detail.

### Find by question

| I need… | Read |
|---|---|
| What is this game, and how should it feel? | [`docs/game-vision.md`](./docs/game-vision.md) |
| What does the Summer port replicate from the browser build? | [`docs/summer-parity.md`](./docs/summer-parity.md) |
| What does each file do? | [`docs/browser-client-map.md`](./docs/browser-client-map.md) (game source), [`docs/support-map.md`](./docs/support-map.md) (packages and tooling), [`docs/summer-module-map.md`](./docs/summer-module-map.md) (port) |
| How do the mapped files fit together? | [`docs/architecture-overview.md`](./docs/architecture-overview.md) |
| What works today? | [`docs/current-state.md`](./docs/current-state.md); detailed evidence in [`docs/what-works-now.md`](./docs/what-works-now.md) |
| How does the built system work? | [`CONTEXT.md`](./CONTEXT.md), [`docs/protocol.md`](./docs/protocol.md), [`docs/data-model.md`](./docs/data-model.md) |
| How do I look at the plant renderer close up? | [`docs/plant-lab.md`](./docs/plant-lab.md) |
| Why was a decision made? | [`docs/decisions.md`](./docs/decisions.md) |
| What is the value, owner or status of a tunable? | [`docs/tunables.md`](./docs/tunables.md), then `config/` |
| What is next? | [`docs/tasks/README.md`](./docs/tasks/README.md), [`docs/improvement-plan.md`](./docs/improvement-plan.md) |
| What is broken? | [`docs/bug-inventory.md`](./docs/bug-inventory.md), [`docs/feature-inventory.md`](./docs/feature-inventory.md) |
| How do I ship, verify or operate it? | [`docs/deploy.md`](./docs/deploy.md), [`docs/checklists/`](./docs/checklists/), [`docs/verify/`](./docs/verify/) |

### Canonical pages

| Area | Single home |
|---|---|
| Rules, vocabulary, task specs, gates | [`DESIGN.md`](./DESIGN.md) |
| Feel, player verbs and scenario atmosphere | [`docs/game-vision.md`](./docs/game-vision.md) |
| Rulings with dates and reasoning | [`docs/decisions.md`](./docs/decisions.md) |
| Current state, detailed evidence and bugs | [`docs/current-state.md`](./docs/current-state.md), [`docs/what-works-now.md`](./docs/what-works-now.md), [`docs/bug-inventory.md`](./docs/bug-inventory.md), [`docs/feature-inventory.md`](./docs/feature-inventory.md), [`docs/ui-inventory.md`](./docs/ui-inventory.md) |
| Built-system map and invariants | [`CONTEXT.md`](./CONTEXT.md), [`docs/protocol.md`](./docs/protocol.md), [`docs/data-model.md`](./docs/data-model.md), [`docs/state-machines-and-invariants.md`](./docs/state-machines-and-invariants.md) |
| World scale, interest and tick budget | [`docs/planet-scale.md`](./docs/planet-scale.md), [`docs/partitioning-lod.md`](./docs/partitioning-lod.md), [`docs/tick-budget.md`](./docs/tick-budget.md), [`docs/summer-world-generation.md`](./docs/summer-world-generation.md) |
| Backlog, history and past passes | [`docs/tasks/README.md`](./docs/tasks/README.md), [`docs/improvement-plan.md`](./docs/improvement-plan.md), [`docs/calamities.md`](./docs/calamities.md), [`docs/history.md`](./docs/history.md), [`docs/bugfix-plan.md`](./docs/bugfix-plan.md) |
| External design reviews | [`docs/design/diggable-planet.md`](./docs/design/diggable-planet.md), [`docs/design/browser-game-references.md`](./docs/design/browser-game-references.md), [`docs/design/genetic-survival.md`](./docs/design/genetic-survival.md), [`docs/design/mutation-decision-clarity.md`](./docs/design/mutation-decision-clarity.md), [`docs/procedural-systems.md`](./docs/procedural-systems.md), [`docs/summer-template-review.md`](./docs/summer-template-review.md), [`docs/plant-legacy-cuda-review.md`](./docs/plant-legacy-cuda-review.md), [`docs/Plant Legacy 100 Feature Ideas Ranked by Fun.md`](./docs/Plant Legacy 100 Feature Ideas Ranked by Fun.md), [`docs/abyssal-garden-source-analysis.md`](./docs/abyssal-garden-source-analysis.md), [`docs/nacre-source-analysis.md`](./docs/nacre-source-analysis.md), [`docs/lantern-shallows-source-analysis.md`](./docs/lantern-shallows-source-analysis.md), [`docs/a-journey-source-analysis.md`](./docs/a-journey-source-analysis.md) |
| Reference and operations | [`docs/tunables.md`](./docs/tunables.md), [`docs/controls.md`](./docs/controls.md), [`docs/art-bible.md`](./docs/art-bible.md), [`docs/what-spores-are.md`](./docs/what-spores-are.md), [`docs/compliance-policy.md`](./docs/compliance-policy.md), [`docs/deploy.md`](./docs/deploy.md), [`docs/checklists/README.md`](./docs/checklists/README.md), [`docs/verify/README.md`](./docs/verify/README.md) |

### Document types

| Type | Examples | Treat it as |
|---|---|---|
| Canonical | `DESIGN.md`, `docs/decisions.md`, `docs/tunables.md` | The rule or value; do not restate it elsewhere. |
| Current | `docs/current-state.md`, `CONTEXT.md`, inventories | What is true today. Update at every gate. |
| Evidence | `docs/tasks/`, `docs/what-works-now.md`, `docs/bug-inventory.md`, `docs/verify/` | Why a claim was accepted; dates and test names still matter. |
| Shelved | `docs/archive/` | Superseded passes and dated logs, kept as evidence. Never current behaviour, never a contract; see [`docs/archive/README.md`](./docs/archive/README.md). |
| Record | `docs/history.md`, `docs/bugfix-plan.md` | What happened; not current state. |
| Proposal | `docs/design/`, `docs/improvement-plan.md`, `docs/calamities.md` | A direction awaiting a task; not shipped. |

**Maintenance:** update the current-state owner in the same change as the code,
append a dated line to `docs/history.md` for a notable change, and keep one home
per fact. `pnpm docs:check` must stay green.

## License

UNLICENSED. All rights reserved until a license is chosen.
