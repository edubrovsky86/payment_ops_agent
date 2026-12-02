# ledger

The double-entry ledger. Balances are derived with `SUM` over entries, never stored.

- **Joins the caller's transaction.** Bound to an open transaction, ledger writes commit atomically with the caller's other writes; bound to the pool, each call is its own transaction.
- **Balanced, single currency.** Checked in code and again at commit by the database.
- **Idempotent.** A repeated key returns the original transaction, or throws `ConflictError` when the request differs. The keys are listed in docs/domain.md.
- **Append-only.** A correction is a reversal linked to the original. A transaction is reversed once, and a reversal can't be reversed. Only the gateway's operator flow reverses, and only manual (`funding`) postings; a wrong system posting is corrected by a fix.
- **The database enforces it too:** append-only triggers, unique idempotency key and `reverses_id`, no zero entries, a reversal that mirrors the original, and foreign keys for the payment and case a posting names.
- **Reconciliation** compares each rail's accounts with its payment totals in one repeatable-read snapshot, so a payment moving between reads isn't a false difference.
