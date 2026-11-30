-- Spore ledger: one row per purse change, written inside the same transaction.
--
-- The client keeps the last fourteen entries so the purse chip can explain
-- itself, but that list is a screenful, not a record: it is cleared on reconnect
-- and never totals anything. Spores are the currency a real-money pass will sit
-- on, so the server has to be able to answer "where did this balance come from"
-- by summing rows.
--
-- `amount` is signed (a purchase is negative), so `SUM(amount)` for an owner is
-- that owner's purse, and a mismatch is a bug rather than a rounding artefact.
-- `balance_after` is the balance the row committed, kept so a human can read the
-- history without re-summing it.

CREATE TABLE IF NOT EXISTS spore_ledger (
    id BIGSERIAL PRIMARY KEY,
    owner_id TEXT NOT NULL,
    world_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    amount BIGINT NOT NULL,
    balance_after BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT spore_ledger_amount_non_zero CHECK (amount <> 0)
);

CREATE INDEX IF NOT EXISTS spore_ledger_owner_idx ON spore_ledger (owner_id, id);
