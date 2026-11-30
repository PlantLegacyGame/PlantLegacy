# The shelf

Superseded documentation, kept because a decision needs its history, and moved out
of the living docs because nobody should read it to find out what the game does.
The front door is [the README](../../README.md); what is true today is
[`../current-state.md`](../current-state.md).

## What may be shelved

- A dated pass whose conclusions are already in an architecture document
  (`art-bible.md`, `calamities.md`, `partitioning-lod.md`, …).
- A narrative log of a finished piece of work: what was tried, what failed, what it
  measured.
- An analysis of another project whose take-list has already been applied here.

## What may not

- A contract: an invariant, an ADR, a state machine, a policy, the tuning index, the
  message catalogue. If it is still binding, it stays where it is enforced.
- A defect that is still open. The bug ledger is a to-do list, not a history.
- Anything unbuilt that a plan still points at. The plan and the document stay
  together; shelving half of it makes the other half a lie.

## Rules

- **Shelving is a move, not a rewrite.** Text is preserved as written; only relative
  links are rewritten (`./x.md` becomes `../x.md`), because the folder changed.
- **One pointer, in the live document.** The live document links the shelf file at
  the place the shelved text used to start, so history is one click away and never
  in the reading path.
- **Never cite the shelf as current behaviour.** A shelved entry is evidence for a
  decision, not a description of the system.
- **Keep the date range in the file name** (`what-works-now-2026-11.md`), so the
  shelf sorts itself and nobody has to guess what an old file is.
- **The shelf is frozen, and the checks know it — narrowly.** Links and table
  shape are still checked, because a broken pointer is broken wherever it lives.
  One currency rule is off here: the prose count of files in `config/`, since a
  shelved record quoting `config: 73 file(s)` is reporting the run it saw, and
  `tools/docs-check/check.mjs` exempts `docs/archive/` for the same reason it
  already exempted `docs/tasks/`. A tunables table is still compared with
  `config/`, because the project treats those tables as current rather than as
  snapshots (`../tasks/README.md` rule 4); a stale default in a shelved record is
  a stale number to fix, not history to preserve.

## Shelved so far

| File | From | Why it is here |
| --- | --- | --- |
| [`what-works-now-2026-11.md`](./what-works-now-2026-11.md) | `what-works-now.md` | The 2026-11-14 reconciliation and the 2026-11-20 to 2026-11-26 title, sky, weather, water and ground passes. The 2026-11-27 ground rebuild superseded them; the live file keeps what that rebuild left standing. |
| [`tasks/`](./tasks/) | `docs/tasks/` | The 23 closed task records (`[x]`, no open items of their own) from T00 to the C21 waves. The index in [`../tasks/README.md`](../tasks/README.md) still lists them, with the pointers here. |
