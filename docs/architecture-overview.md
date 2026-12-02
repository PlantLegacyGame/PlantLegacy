# Architecture overview

The three maps own the file lists: [browser/client](./browser-client-map.md),
[support](./support-map.md) and [Summer](./summer-module-map.md). This page is
the synthesis; [`CONTEXT.md`](../CONTEXT.md) owns interfaces and invariants.

## One authority, two renderers

The **TypeScript browser build** is the reference. Vite/Three.js and the WebGPU
plant path draw the world; the Node server owns growth, economy, persistence and
the protocol; PostgreSQL is its durable store.

The **Summer port** is a parallel Godot/GDScript implementation. Its client and
HUD are separate, but growth, plant state, saves and the two-client flow are
authority decisions, not view state. It is a local playable grove today; the
620 m body and hosted path remain ahead.

They share rules, not executable code: shared rules live in
`packages/shared/src`, are mirrored where the port needs them, and are compared
by the Summer config, golden, parity and restore gates.

## Ownership

| Area | Root | Map | Role |
|---|---|---|---|
| Reference client | `apps/client/src` | browser | Vite entry, networking, terrain, player, UI, SDF/WebGPU renderers, environment |
| Reference server | `apps/server/src` | browser | HTTP/WebSocket, world/tick, growth and economy, accounts, persistence, dev commands |
| Shared rules | `packages/shared/src` | browser | Config/schema, protocol, growth, planet/terrain, physics, economy, weather |
| Support packages | `packages/input/src`, `packages/weather/src` | support | Input action state machine/bus; deterministic weather and climate |
| Build/entry points | `apps/client/*.html`, `vite.config.ts`, `apps/server/scripts` | support | Browser shell, Plant Lab, build config, server probe |
| Engineering tools | `tools` | support | Config/docs/golden gates, terrain parity, Summer runners, sim bots, map generator and tests |
| Summer port | `summer` | Summer | Client/HUD, authority, planet/grove field, saves, scenes, proof runners |

`config/*.json` is data and deliberately outside the maps; [`tunables.md`](./tunables.md)
owns it. CI, Docker/ops and docs have their own owners.

## How a change flows

1. **Config becomes rules.** `config/<system>.json` is loaded through
   `packages/shared/src/config` (or the Summer mirror); gameplay reads typed
   values, not files.
2. **The authority decides.** Browser `ops`/`tick` files apply growth, damage,
   weather, economy and persistence rules; shared protocol and growth/terrain
   rules keep clients from inventing a different answer.
3. **Clients exchange intents and snapshots.** Browser `net`/`renderers` and
   Summer `network`/client scenes consume server state and send commands; the
   view never owns canonical plant state.
4. **State lands in the store.** Browser `ops/persistence` and SQL migrations
   hold plants, accounts, world/terrain edits, player state and the spore ledger;
   Summer uses its grove save/manifest for the local slice.
5. **Gates check the seams.** `tools` verifies config, terrain parity, Summer
   config/golden/restore, palette, docs and release contents. `tools/code-map.mjs`
   regenerates the maps and fails on uncovered or extra paths and stale output;
   `tools/code-map.test.mjs` proves those failures in isolated fixtures.

For interfaces, port gaps, wire shapes or the reason behind a rule, follow
[`CONTEXT.md`](../CONTEXT.md), [`summer-parity.md`](./summer-parity.md),
[`protocol.md`](./protocol.md), [`data-model.md`](./data-model.md) or
[`decisions.md`](./decisions.md) and the owning task record.
