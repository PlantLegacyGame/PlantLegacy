# P0.6 — shared-World topology spike

**Status:** local half passed 2026-12-01; hosted half not run (no upload is
authorised in this build turn). This is a runbook, not evidence that Summer's
fleet behaves as expected.

A **grove** is one shared persistent Summer World. This spike asks one question:
does Summer's own queue fill an existing grove, wake a sleeping one, and start a
new one only when none has room, while the grove saves and restores? If it does
not, the scale plan stops here; no data-core work makes a broken topology work.

## What is configured

| Setting | File | Value |
|---|---|---|
| Lifetime | `world.json` | `persistent` |
| Players per grove | `world.json` `capacity.max_players`, queue `maxPlayers` | 16 |
| Placement | `summer.build.json` queue `placement` | `open_world_first` (the field name is the spike's first check) |
| Server tier | `world.json` `placement.server_tier`, `summer.build.json` server tier | `standard` |
| Save | `world.json` `persistence` | checkpoint, 60 s recovery point, schema `plant_legacy.grove.v2` (worldgen guard; v1 refused), drain 120 s |
| Plants per grove | `network/game.gd` | 32 |
| Compost | `network/game.gd` | oldest absent plant after 14 days |

The queue field is deliberately called out above. Summer documents the
`open_world_first` policy but not an exact JSON example; `queue.placement` is the
reading used here. If the hosted build rejects it as an unknown field, move the
value to the field the error names and record the answer in
[`docs/tasks/P01.md`](../../docs/tasks/P01.md). Do not guess twice.

## Small and Standard variants

Standard is the checked-in launch variant: `world.json` placement tier and
`summer.build.json` server tier both say `standard`, and the queue still holds
16. For the Small spike, change exactly those two values to `small`, keep the
queue at 16, and run the same hosted steps. Do not silently lower `maxPlayers`
to make 16 fit: a Small World that cannot hold 16 is the answer, and Standard is
the fallback. `capacity.max_players` in `world.json` and `maxPlayers` in the
queue must stay equal in both variants.

## Local evidence (2026-12-01)

Command, engine 4.7.2.stable.mono.custom_build.94e9d7c2e, package 0.8.8:

```sh
PL_TOPOGRAPHY_PROBE=1 Summer.exe --path summer --summer-local-play 2 \
  --summer-local-play-headless --summer-local-play-timeout 20
```

Observed after P2 removed the free growth (a normal run seeds nothing):

```text
PL_GROVE_SAVE has_save=false schema=plant_legacy.grove.v2
PL_GROVE_RESTORED plants=0 nodes=0 tallest=0.00 energy=0.00 water=0.00 minerals=0.00 revision=0 sequence=0
PL_GROVE_READY world_id=local-world:plant-legacy placement=local definition=plant-legacy queue=plant_legacy local=true
PL_GROVE_GROUPS_RESTORED expected=0 active=0 unique=0 matched=0
PLANT_LEGACY_PLANTED id=p1 seat=0 ...
PLANT_LEGACY_PLANTED id=p2 seat=1 ...
PL_GROVE_PROBE_CHECKPOINT
PL_GROVE_SAVE_COMMITTED id=grove-1 revision=1 plants=2
PLANT_LEGACY_TICK t=1 ... tallest=0.15
PLANT_LEGACY_TICK t=19 ... tallest=0.15
SUMMER_LOCAL_PLAY_RESULT ... "players":2 ... "script_errors":0 ... "ok":true
```

The tick line stays at the 0.15 m seed height because no node has been paid
for. `pnpm summer:restore` seeds a real `saved_world` and proves the restore
path and group recreation:

The seeded run reports two plants and 17 nodes with the saved energy total, two state
groups re-read by key and state, and a respawn on seat 14 that keeps the original group
after the seat binding is cleared. The exact marker lines are in
[`docs/tasks/P01.md`](../../docs/tasks/P01.md).

`PL_GROW_PROBE=1` sends real grow Commands through the command stream. A radicle
and two cotyledons are accepted; a third cotyledon is refused by the lifecycle
limit (`PL_GROW_PROBE_OK paid=3 denied=true`). The tick still never moves
`tallest`. A 16-client Local Play run joined all 16 seats, planted 16 records and
committed `plants=16`, with `script_errors:0` everywhere.

A 17-client run is not a clean pass: Local Play admits all 17 sessions and warns
that a hosted queue would never form that match. The authority refused the 17th
with `match_full` (no 17th seat or plant), which is the game-side cap, but the
transport/queue cap is a hosted check. Do not read the local warning as proof of
`open_world_first`.

`summer/tests/restore_runner.gd` separately validates a saved document (including
malformed graphs and over-32 records) and composts only the plant absent for more
than 14 days. `summer/tests/lifecycle_runner.gd` proves one owner keeps one plant
across seats and that a stale seat is released rather than handed to another
owner. `summer/tests/growth_authority_runner.gd` proves the paid graph: charged
totals, no free tick height, and a dry-plant refusal. `pnpm summer:restore` adds
the real seeded `load_save`/`finish_restore`/state-group path, re-reads every
group by its plant key and published position/height/stage, and exercises the
leave-reclaim case through the same session-seat cleanup `_on_session_left` uses,
then reclaims the owner on a different seat.

What Local Play does **not** prove: Local Play has one World and an in-memory
save store. It cannot fill groves A and B, wake a sleeping grove, return through
My Worlds, survive a host restart, or produce a dashboard cost. Those are the
hosted checks below. The seeded fixture proves restore code and group creation,
not persistence across a process restart.

## Hosted run (one authorised session, two devices or two installs)

1. Upload a **private preview Build** with this project. Do not publish it to
   players. Confirm the dashboard shows the Build as preview.
2. Open client A and client B. Both join queue `plant_legacy`. Confirm the
   authority logs one `PL_GROVE_READY` with a real `world_id` and both players
   appear in the same grove.
3. Fill grove A: connect 16 clients. Confirm exactly 16 `PLAYER_SPAWNED` lines
   in A and a 17th connection starts a second World. If 17 starts a new World
   without filling A, the placement field is not taking effect: stop and fix it.
4. Leave all 16. Wait for the World to sleep (the dashboard or the API reports
   it; sleeping may take the configured drain). Reconnect one player. Confirm
   the same `world_id` wakes, restores, and its plant returns. A new World id
   here is a restore/topology failure, not a slow wake.
5. Leave one plant offline for the compost window (14 days) is not practical in
   one session; use a test Build with `COMPOST_AFTER_SECONDS` temporarily small
   and record that the production value is 14 days.
6. Read the dashboard's usage panel for the session: memory, CPU, World count
   and any overage. Record the actual numbers; the public rate card is still
   `[TABLE PLACEHOLDER]`, so a number here is the only cost evidence.
7. Repeat once on `small` and once on `standard` if the dashboard exposes both.
   The local build only proves `standard` parses.

Pass conditions: A fills to 16, 17 starts B, B fills, a sleeping A wakes with
the same id and plants, no save errors, and the dashboard bill is inside the
free baseline. A failure at any step stops the scale plan; file the actual
`world_save_*` or placement error here before changing code.

## Capacity readings this spike must confirm

| Groves | Players at 16/grove | Servers | Main-loop CPU | Memory at Standard |
|---|---|---|---|---|
| 1 | 16 | 1 | 0.5 CPU | 1 GB |
| 4 | 64 | 4 | 2 CPU | 4 GB |
| 8 | 128 | 8 | 4 CPU | 8 GB |
| 32 | 512 | 32 | 16 CPU | 32 GB |

The main loop gets one CPU per server regardless of tier. Larger tiers add
memory and parallel loading, not a faster World. 512 sessions at 16/grove is 32
Standard servers; whether the free baseline covers even 1–4 is unknown until
step 6. The capacity governor (ADR-096) is what prevents an unseen overage.
