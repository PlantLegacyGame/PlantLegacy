# Controls

**Status:** implemented (C01 foundation, C04 settings). The named-action input abstraction is complete; bindings are loaded from `config/controls.json` (active, 7 values) and a player's rebinds are a per-device override map on top of it (`config/controlOverrides.ts`). `config/controls.json` is no longer a stub.
**Source of truth:** DESIGN.md Part 17 (controls) and Part 18 (UI and HUD); the C01 and C04 tasks.

## Summer build (P01 local slice)

The Godot/Summer client under `summer/` is a **local playable grove**, not the browser
demo. It follows the same growth interaction as the browser build, with Summer's own
input path. Gameplay reads named actions, never raw keys: `client/input_actions.gd`
builds every action from `config/controls.json` through the config mirror, so a binding
is data and the HUD's key badges are read from the same table the input path uses.
`pnpm summer:controls` fails if an action loses its keys, two actions claim the same key,
or a gameplay script starts reading a raw keycode.

**The port's bindings are the browser's bindings.** Every keyed action here is a browser
action under its browser name, and its keys come from that action's row in
`config/controls.json`; the port declares no literal key of its own, and
`pnpm summer:controls` asserts that each port action matches the browser row (same keys)
and that no port action invents one. What the port has not built — Root Sight, emotes,
inventory and hotbar slots, the dev panel — keeps its browser row in the config but is
not registered here, so **no key in the port means something different from what it
means in the browser**. Camera orbit and pan are the browser's mouse rows and are wired
to the rig, not to keys.

| Action | Key | Notes |
|---|---|---|
| Pan (`camera_pan_forward` / `_backward` / `_left` / `_right`) | `W` / `S` / `A` / `D`, arrow keys | The browser's own action names and camera-pan keys. A rooted plant pans the camera with them; a body with a motile mutation gene (`motile_crown`) is the only one these keys also move (see below) |
| Orbit / pan / zoom | Left-drag / right-drag / wheel | The browser's mouse rows: `camera_orbit` `left_drag`, `camera_pan` `right_drag`, `camera_zoom` `wheel`. A press that moves less than 4 px is a click, not a drag, so selecting a part and right-click cancelling still work |
| Recenter camera | `Space` | The browser's `camera_recenter` row. Frames the player's plant at `camera_start_distance` from `camera_recenter_elevation` |
| Grow Mode | `G` | Same action name and key as `config/controls.json` |
| Cancel aim, leave Grow Mode, close the key card | `Esc`, right-click | The right-click binding is read from the config's `grow_cancel` mouse field |
| Key card | `H` | Built from the same config table, so it cannot list a key that does not work |

**There is no jump.** A player is a rooted plant (RULE_1), not a body that hops, and the
browser has no jump action either — its `Space` is `camera_recenter`. The port therefore
never lifts the body off the ground: gravity settles it onto the surface and nothing
lifts it again.

### Camera

The camera is the browser's orbit rig brought over: a target at the body plus
`camera_pivot_height_m`, a damped orbit, a screen-space pan, wheel zoom clamped to
`camera_min_distance`..`camera_max_distance`, and `Space` to recenter. On touch it is
the browser's own four gestures: one finger pans, two fingers orbit, the pinch between
them zooms, and a double tap recentres; the stick overlay claims its own touches first,
so a thumb on the stick never drags the camera. Its numbers are
read from `config/render.json`, not copied: `camera_smoothing` is an OrbitControls
per-frame factor, so the port converts it to a time constant
(`k = -60 · ln(1 - factor)`) and the glide is the same at 30 fps as at 144. `pnpm
summer:camera` checks the angular rate (one window-height drag = one turn), the polar
bound, the zoom clamps, distance-proportional panning, recentring, the damping curve and
the 4 px click/drag threshold.

The touch overlay supplies a left stick on mobile, and presses the same named actions.
While an aim drag is in progress the HUD shows the live direction word and whether
the selected part's sector accepts it, using the same `Growth.validate_direction` check
the commit uses.

### Does the plant walk? (decided: rooted unless a gene moves it)

**A plant is rooted.** `W`/`A`/`S`/`D` and the arrows are the browser's
`camera_pan_*` keys: they pan the camera. The body only leaves its spot when the
genome holds a mutation with `movement.translocate: true` — in the shipped
`config/mutations.json` that is `motile_crown` alone. The browser uses the same
field for its reroot crawl, so the port is not inventing a movement verb: it is
withholding the one the browser gates behind a mutation.

The gate lives in `network/genes.gd` (`can_locomote`) and is enforced in
`client/player_owner.gd` every physics frame, not only at spawn. The touch
stick writes `camera_pan_*`, so it pans when rooted; a motile body walks with
it. `client/main.gd` pans the camera from those actions only while the genome
has no locomotion, so the keys never do both.

The browser's mutation roll is not ported yet, so a dev build grants a genome
with `PL_GENE=motile_crown` (comma-separated, validated against
`config/mutations.json`). The HUD's `Movement:` line is the same read: it says
`Rooted · no mutation genes` by default and names the genes when granted. The
server-side mutation receipt remains the hole this seam fills later.

This resolves the earlier open question in favour of the player's stated rule —
*the player cannot move unless they have mutation genes* — without adding a free
walk. The pose/teleport check still covers spawn and a refused pose.

### Settings → Controls (per-device rebinding)

`O` opens the settings sheet (`client/settings_sheet.gd`). It lists every action in the
action table with what it does, its current keys, **Rebind**, **Reset**, and **Reset this
device**.

- **The config stays the default.** `config/controls.json` is never written. A change is
  stored as an override in `user://controls_overrides.json` under a per-device key
  (`desktop` / `touch`), the port's version of the browser's `plantlegacy.controls.v1`
  localStorage map. A later config fix therefore still reaches a player for every action
  they did not rebind.
- **One key, one action.** Binding a key that another action holds takes it from that
  action. If that was the action's only key it becomes **unbound**, which is stored as an
explicit empty override — falling back to the config would silently hand it the same key
  back and leave two actions on one key. *Reset* is the way back to the config's key.
- **Per device, not per account.** Touch gestures are fixed (one-finger pan, two-finger
  orbit, pinch zoom, double-tap recentre), so the touch device says so instead of
  offering rows that cannot change.
- **Modal.** While the sheet is open the body keeps its accepted pose but no movement
  or world tap reaches the grove. `Esc`, `O` or **Close** leaves it.
- **Test hook.** `PL_CONTROLS_PATH` points the store at another file, so
  `pnpm summer:controls` can prove the rebind, steal, unbound and reset rules without
  touching a real profile.
- **The HUD follows the table.** The action bar's badges and the key card are rebuilt
  when `InputActions.revision()` changes, not only at startup, so a rebind made in the
  sheet is visible in the bar and the card immediately.
- **The key card is addressable by action.** The HUD keeps `action -> row`, so a test asks
  for a row by action (`hint_row_text("grow_mode_toggle")`) instead of matching the words
  in whatever row happens to be on screen.
- **A real press, not just a handler call.** The windowed capture probe
  (`PL_CAPTURE_PATH`) drives the rebind through `Input.parse_input_event`, the same pipe an
  OS key press uses: the sheet's `_input` receives it, the store saves it, the HUD redraws,
  and pressing the new key again reports `Input.is_action_pressed("grow_mode_toggle")` as
  `true`. Its last frame prints `PL_UI_CAPTURE_DISPATCH … capturing= status=grow mode toggle
  is now L grow_button=Grow  [L] action_held=true`.

### Why a debug window appears and closes at once

Measured on this machine (engine 4.7.2, package 0.8.8):

| Run | Life | Cause |
|---|---|---|
| `--path summer` with no probe variables | window stays open (still alive after 8 s) | none; the join fails with `unavailable` and logs *"This run has no Summer platform session"*, and the client waits on the seed sheet |
| same, with `PL_CAPTURE_PATH` set | exits in about 4–5 s (measured 4.7 s including engine start-up) | `dev/ui_capture.gd` writes its frames and calls `quit()` — that is the screenshot harness doing its job |
| `--summer-local-play N --summer-local-play-timeout <s>` | exits at the timeout | Local Play stops every process it started when the timeout ends |

So a window that flashes usually inherits `PL_CAPTURE_PATH` (or a local-play timeout)
from the shell that launched the editor. The dev probe is loaded only in a debug build
with that variable set, and the release pack excludes `dev/*`, so a player's build can
neither take a screenshot nor quit itself this way.

1. Start Local Play from the repository root:
   `"${LOCALAPPDATA:-$HOME/AppData/Local}/SummerEngine/current/Summer.exe" --path summer --summer-local-play 2 --summer-local-play-headless --summer-local-play-timeout 15`
for a headless proof, or omit `--summer-local-play-headless` to open two local windows.
On this machine the full path is
`C:/Users/khmer/AppData/Local/SummerEngine/current/Summer.exe`.
2. The sowing panel offers the four `config/archetypes.json` temperaments. Choose one;
the authority validates it and plants your one persistent body where you enter. A
headless run selects `verdant` unless `PL_SEED_ID` names another seed.
3. `G` (or the Grow button on touch) toggles Grow Mode. Click a paid part of your own
plant; the authority returns its priced options on the right.
4. Choose an enabled option, then **press on the world, drag below** the selected part
for roots or **above** it for shoots, and release to confirm. Tapping the part alone only
opens its menu. `Escape` or right-click
cancels. Nothing is charged until the release is accepted; a refused aim leaves the
graph and resources unchanged. Cotyledons and leaves need a diagonal shoot, while a
straight-up drag is a stem direction; the client says so rather than spending a
command on a sector the authority will refuse.

The `summer:aim` harness drives seed → menu → press/drag/release → grow with two clients
and must reach a four-node seedling. It pushes the screen events through the viewport:
the radicle uses `InputEventScreenTouch` and the shoots use mouse drags, so the input
wrapper and the touch branch are exercised headlessly. It is still not a real-device or
windowed check. `summer:growth-aim` checks the direction math directly. The dev-only
probes (`PL_GROW_PROBE`, `PL_AIM_PROBE`, `PL_DEV_PROBE`) are not part of the player's build
and are excluded from the release pack.

Plant Lab is a dev page with its own keys and HUD, documented in [`plant-lab.md`](./plant-lab.md); it is not one of the bindings below.

## Current bindings (from `config/controls.json`)

| Action | Binding | Notes |
|---|---|---|
| Orbit camera | Left-drag / Middle-drag / Two-finger drag | `OrbitControls`; camera rotates around its target |
| Pan camera (mouse) | Right-drag | `OrbitControls` screen-space pan (moves camera + target) |
| Pan camera (keyboard) | `W` / `ArrowUp` | Move camera forward on ground plane |
| Pan camera (keyboard) | `S` / `ArrowDown` | Move camera backward on ground plane |
| Pan camera (keyboard) | `A` / `ArrowLeft` | Move camera left on ground plane |
| Pan camera (keyboard) | `D` / `ArrowRight` | Move camera right on ground plane |
| Pan camera (touch) | One-finger drag | Drag on world pans camera |
| Orbit camera (touch) | Two-finger drag | Two-finger drag orbits around the target |
| Zoom (mouse/touch) | Scroll wheel / Pinch | `OrbitControls`, smooth continuous zoom |
| Zoom (keyboard) | `-` / `+` (or `=`) | Smooth keyboard zoom with acceleration/damping |
| Recenter camera | `Space` / Double-click ground / Double-tap | Frames root node |
| Select node | Left-click / Tap | In Grow Mode: opens growth options. In Normal Mode: focuses camera on node. A near-tie between a parent's and child's pick sphere goes to the deeper node |
| Name a part | Hover a plant part | Shows `Leaf #2` and its place in the plant, plus how many growth options the server reports. The "click to see what it can grow" promise appears only when that count is above zero |
| Grow Mode toggle | `G` | Toggles between Normal Mode and Grow Mode |
| Root Sight toggle | `R` | Toggles organic ground cutaways & subterranean camera elevation. It also opens by itself when a radicle or root starts growing (`root_sight.auto_open_on_root_growth`); a hand-close then stands until the next buried part starts |
| Root Sight toggle (touch) | Screen-edge button | The same toggle, because a touch player has no `R`; it is why the action bar carries Root sight |
| Emote wheel | `E` | Opens emote selection |
| Inventory / Overview | `I` | Opens the inventory and plant overview together; once they are up, toggles the inventory only, so closing one panel never takes the other with it |
| Inventory slot 1–10 | `1`–`9`, `0` | In the world, selects and uses a hotbar slot. With the inventory open, moves the inventory selection only, where typing a count is the point |
| Collect drop | Left-click a drop within `render.drop_pick_distance_m` | Sends `DROP_COLLECT` for a dung, remains or fragment marker. The server owns the reward and removal |
| Shop | Spore chip `+` / title screen Shop button | Opens the shop panel; the balance and prices are the server's |
| Cancel growth / Close panel | `Escape` / Right-click (context) | Cancels growth drawing, closes the open plant panels or wheel, otherwise opens the pause menu. A panel's own close button closes that panel alone |
| Pause menu | `Escape` in the world | Resume, Settings, Controls, Leave to title. Also the action bar's Menu button, so it is reachable on touch |
| Settings | `O` | Opens the Settings sheet (Settings / Controls tabs). The same sheet is reachable from the pause menu, so `O` is a shortcut, not the only door |
| Operator readout, growth readout | dev panel → Debug | The tick card and the growth readout are switches in the dev panel. They were F3 and F2: F3 is the browser's find bar in Chrome and quick-find in Firefox, and both are function keys a browser game must not claim |
| Dev panel toggle | `` ` `` (backtick) | Opens dev panel with admin commands (only with `?dev=1`). The dev panel's Debug tab also owns the three readouts below |
| Dev camera limits | Dev panel → Camera → Unclamped Distance | Dev-only. Two things stop a long shot: the size class's orbit cap, and the spring-arm collision, which pulls the eye back to the first solid thing between it and the orbit target - in a planted field that is usually a neighbouring plant, not the terrain. A grown body cannot reach the 80 px tier boundary inside either. The toggle suspends both and deepens the far plane to 20 km, so a measurement can frame a plant from any distance and height |
| Planet orbit view | Dev panel → Camera → Orbit Planet / Local View | No key binding by request, and no config action either: the two buttons call `cam.setPlanetView()` directly, so there is nothing in `config/controls.json` to rebind |
| Debug overlay | dev panel → Debug → Metrics overlay | Unbound on purpose. It used to be a bare `Shift`, which fired every time a player held shift to select or capitalise, and swallowed the modifier. |
| Hints | `H` | Shows the key list on demand and re-enables hints. Hints themselves are contextual: each one appears once, when it is relevant |

Regenerating the test plant has no binding. It is a button in the dev panel's
Plant section (`?dev=1`). It used to be bound to `P`, while this page said `R`,
so a player following the page could replace their plant with a test specimen;
the binding is gone from `config/controls.json` and from the Settings → Controls
table, which now filters every `dev`-context action.

Input is sampled and sent to the server at 20 Hz. The camera is client-side and
server-unvalidated: `INPUT` frames are stored and only advance `lastInputTick`
(ack-only heartbeat), and the unused `validateMovement` helper has been deleted
rather than left as a pretend movement check. `REJECT` is returned for invalid
growth intents, not for movement. The client never moves its own cube.

Hints are contextual: each appears once, when it is relevant, for
`ui.hint_card_duration_ms`. `H` (or the bar's Hints button) shows the three-line
key list on demand. The vitals card reads real tile totals once the server sends
`RESOURCE_UPDATE` data.

## No function keys

Nothing in the game binds `F1`-`F12`, and no bare modifier acts as a toggle.
Function keys belong to the browser (find, reload, fullscreen, devtools), and a
bare `Shift` or `Alt` is a key players hold while doing something else. The
metrics overlay, growth readout and tick card are switches in the dev panel's
Debug tab instead.

## Action bar

The bottom row names every verb that used to be keyboard-only, with its key as a
badge: Grow (`G`), Root sight (`R`), Inventory (`I`), Chat (`T`), Emotes (`E`),
Hints (`H`), Menu (`Esc`). On a coarse pointer the badges are dropped, the targets
grow to 48 px and the row wraps instead of overflowing a phone, which is how those
verbs are reachable on a phone at all. Root sight is in the bar because a touch
player otherwise had no door into the underground view: `R` was its only binding.

## Phone layout

- The vitals card drops below the status card and spans the width.
- Inspect and Inventory become one full-width sheet with an Inspect / Inventory
  switch at the top, instead of two half-width columns.
- Chat opens full width above the action bar instead of as a corner column.
- The mode badge rides inside the action bar, so it can never overlap it.
- Nothing names a key on a finger layout: the action bar drops its badges, the
  pause rows drop theirs, and contextual hints swap their text for the `touchText`
  written beside it.

## One home for the finger copy

Every word a phone is told about its own controls lives in
[`apps/client/src/ui/touchCopy.ts`](../apps/client/src/ui/touchCopy.ts): the
gesture table the Settings → Controls tab renders, the title screen's one hint
line, and the two device-specific lines of the Hints card. It was three copies
before that (a config key, a table in the settings panel and a string in the title
scene) and they had already drifted. The keyboard card still comes from
`config/onboarding.json`, and the touch card borrows that card's last line, so the
game's description of what the player is has one owner.

## Grow Mode vs Normal Mode

- **Normal Mode (default):** Left-click a node → camera smoothly focuses on that node. No growth panel opens.
- **Grow Mode:** Press `G` to toggle. Left-click a node → growth options panel opens for that node. Select an option, then drag on the canvas to set growth direction, release to confirm.

Mode is shown without a line of text in a readout: the screen edge takes a green
tint, and the bar's Grow button is held down with a `GROW MODE` badge above it.
The pointer keeps its usual shape - the direction being aimed is drawn on the
plant itself, so nothing about the cursor has to change.

## Chat (T05)

- **Chat panel** (`T` key): proximity and world tabs, send on Enter, auto-shows briefly on new messages, scrollback capped at 50 messages. Full width above the action bar under 560px.
- **Rate limiting:** world chat limited to `chat.world_rate_msg_per_min` (default 12/min).
- **Block:** right-click any chat message → Block player. Blocked players' chat and emotes are hidden from you. Block persists for the session.
- **Report:** right-click any chat message → Report. Opens a modal dialog with pre-filled target, reason dropdown (RULE_6 categories), free-text additional info, and optional block checkbox. Reports are sent server-side with a context snapshot of recent chat lines. Rate-limited to `reports.report_rate_limit_per_min` (default 5/min).

## Implemented by C01

- Named-action input abstraction (`camera_pan`, `select_part`, `grow_mode_toggle`, …) and device producers for keyboard, mouse and touch.
- Loading bindings from `config/controls.json`; every key code is data, not source.
- Context rules: modal > text input > context actions > camera.
- Gameplay code reads action state via `isActive(actionId)`, never raw keys.
- `InputBus` with `isActive`, `wasPressed`, `getAxis` for 2D movement axes.
- **Emote wheel UI** (`E` key): circular emote selector with center close button, click-outside to close, Escape to close. Sends `/emote <id>` via chat message type.
- **Inventory/Overview panel** (`I` key): centred panel with plant stats and the server's inventory slot grid. The grid and the always-on hotbar are fed by `INVENTORY_SYNC` / `INVENTORY_SLOT_UPDATE`; number keys `1`–`9` and `0` select and use outside the inventory, and select only while it is open. Drag-and-drop reordering is not built yet.

## Implemented by C04 (settings and rebinding)

- **Per-device rebinding.** Settings → Controls lists the actions in the current
  device's layout and rebinds on a key press. The change is an override map
  (`plantlegacy.controls.v1` in `localStorage`), never a config write: the
  server's table stays the source of defaults, and a later config fix still
  reaches a player who rebound something else.
- **One key, one action.** Assigning a key takes it from whichever action held
  it, and the sheet says which actions lost it. An override for an action the
  config no longer has is ignored, not resurrected.
- **The table is filtered by device and context.** Every `dev`-context action is
  hidden from the player's sheet; the dev panel keeps its own buttons.
- **Reset to the config.** The sheet can drop every override for the device in
  one action.

## Camera feel

The table above says what moves the camera; this says how it is allowed to move.
Every number here is a key in `config/render.json`, not a literal.

- **Framing is per state, and a state change is a settle.** A recenter frames the
  player's plant at `camera_start_distance` (6 m — "close enough to read a
  seedling"); Root Sight lowers the floor to `camera_min_distance_root` (0.15 m) so
  a root tip is readable, while the world floor stays `camera_min_distance` (1 m)
  and the ceiling `camera_max_distance` (2,000 m). A move between two framings must
  interpolate: a camera that cuts reads as a bug even when it is faster.
- **One damping, and it is a time constant.** `camera_smoothing` is
  `OrbitControls.dampingFactor` (0.14). Its own note is the reason this is a rule:
  damping is applied per frame, so a value tuned at 60 fps becomes a longer glide at
  27 fps. A second rig must convert it to `1 − exp(−dt · k)` rather than copy the
  number.
- **The arm snaps in and eases out.** The pull-back in the dev-camera row above is
  a spring arm. The asymmetry is the rule: when something crosses between the eye
  and the target, the distance is taken in the same frame and only given back over
  time. A symmetric approach spends frames inside a neighbour's canopy, which is the
  one case a player reports as "the camera went inside a plant". (The pull-back
  exists; the asymmetry is stated here for the first time, so read it as the contract
  the rig has to meet rather than a description of it.)
- **Straight down stays level.** `camera_pole_lock_angle` (0.35 rad) keeps the
  previous screen-up near the poles instead of taking the surface normal; without
  it, a 180 px sideways drag at the top of the orbit rolled the picture 84°.
- **The planet is a camera state too.** Local view and the planet view are two
  framings of the same orbit, reached from the dev panel today
  (`cam.setPlanetView()`); the orbit caps are per size class, and a move between
  them settles like any other state rather than cutting.
- **The eye only leaves the surface on purpose.** The camera may not enter the soil
  except in Root Sight, and only while that mode holds a cavity
  (`state-machines-and-invariants.md` INV-RS-14, INV-RS-15). The camera never sees
  through dirt, so it must not be flown into it: a neighbour's roots are information
  a player has to be in a mode to read.
- **Framing a part keeps its junction in view.** Clicking a node frames that node,
  but a mutation is read at the collar it grew from, so the framing has to hold the
  parent as well. A close-up of a limb with no joint in frame is a close-up of a
  texture.
- **Nothing shakes the camera.** Harm is carried by the damage vignette
  ([`ui-inventory.md`](./ui-inventory.md)), not by the eye: on a third-person orbit
  a shake moves the frame the player is aiming in, and the vignette already says
  "that was you".

## Not built yet

- **Growth aiming on touch** beyond tap-to-pick: the aim still follows a drag
  rather than a long-press-then-drag gesture (DESIGN 17.5). The camera, the
  action bar, the reroot pad and the panels all work on touch today.
- **A gesture producer beyond the six configured gestures.** `bindings_touch`
  holds one-finger drag, pinch, two-finger drag, double-tap, tap and the
  edge button; a seventh gesture needs both a producer and a config row.
- **Drag-and-drop reordering** in the inventory: slots select and use, and do not
  yet move.

## Contract C01 satisfies

- Every **desktop** binding is a tunable in `config/controls.json`; no key code in
  source. The six touch gestures are the stated exception: three.js gets
  `ONE: PAN` and `TWO: DOLLY_ROTATE` in the controls setup in `main.ts`, the edge
  button and the double-tap are hand-wired, and `bindings_touch` is the written
  specification of that set — which is why `config:keys` allowlists it instead of
  pretending a producer reads it.
- Actions are **named** (`camera_pan`, `select_part`, `grow_mode_toggle`, …), not
  raw keys. Producers translate devices into actions.
- Desktop first; the six touch gestures and the finger copy exist, and growth
  aiming is the remaining touch gap.
- Remapping is data, not code: the settings UI writes the same binding shape it
  reads, per device, as an override.
- Input only produces **intents**. The server validates them (RULE_27).

## Where the binding table lives

`config/controls.json` is the table — `bindings_desktop` (28 actions, read by the
keyboard and mouse producer) and `bindings_touch` (6 gestures, the written
specification of what the touch handlers implement). This page lists what a player
can press and why; it is not a second copy of the config, and it does not restate
every default key. A new binding is a config row plus a row here, and a player's
change is an override of that row, never a third table.
