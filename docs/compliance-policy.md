# Compliance policy

**Status:** drafted by T00. Enforced by **T40** (weeks 64–65).
**Machine-readable copy:** `config/compliance.json` → `values.policy_lines`.

This is a five-line illegal-content-only policy, required to keep payment rails
and hosting alive. It is a compliance floor, not moderation (RULE_6, RULE_12).

## The policy

1. We remove content that depicts or facilitates child sexual abuse material.
2. We remove content that contains a credible threat of violence against a person.
3. We remove content that publishes another person's private personal information.
4. We remove content that facilitates illegal activity.
5. Nothing else is removed for content reasons; offensive, political, weird and
   hostile expression stays.

## Scope

Applies to: chat, profiles, trade listings, direct messages, guild names and
mottos, mail, reviews.

## What this policy does not do

- It does not rate, rank or hide content for being unpleasant.
- It does not create a general moderation queue.
- It does not tell the reporter what action was taken.

## What the player is told

Not part of the five-line floor and not a legal artifact — it is the sentence that
makes the entry honest, and it is cheaper than a support inbox. It belongs before
public alpha, beside the terms and privacy policy T40 owes.

The title screen should state, once, in plain language, four things.

**What the game contains** — a plant that can die, and other players who can
damage it; anything else a player should know before the first minute.

**What it does with data** — that play sends only what the game needs to this
server, what is kept in the browser, and how to erase it.

**How to stop** — leaving is always allowed and nothing is lost by it.

**How to reach a person** — one address, not a form.

Rule: this text is a player-facing copy of `config/compliance.json` and the privacy
policy, not a third statement with its own wording. If either changes, this changes
in the same commit.

## Still required before public alpha (T40)

Age gate, terms of service, privacy policy, parental rules, admin triage page,
and the isolated admin role. Minimum age and payment provider depend on country
and storefront — see DESIGN.md Part 16 item 5.
