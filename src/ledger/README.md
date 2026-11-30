# ledger
The double-entry ledger: contracts and the Postgres implementation. Balances are derived with `SUM` over entries, never stored.

- **Interfaces:** `LedgerWriter` (`post`, `reverse`, `withTransaction`) and `LedgerReader` (balances, accounts, transactions). `LedgerRepository` implements both in SQL. Bound to the pool, each call runs in its own transaction. Bound to an open transaction (`withTransaction(trx)`), it joins the caller's, so ledger writes commit atomically with the caller's other writes.
- **Rules:** a transaction has balanced entries in one currency. A repeated idempotency key returns the original transaction, or throws `ConflictError` when the request differs. Posted rows are never changed: a correction is a reversal linked to the original, a transaction is reversed once, and a reversal cannot be reversed. `LedgerKey` builds the idempotency keys listed in docs/domain.md. The pure checks live in `ledgerEntries.ts`.
- **Database enforcement:** the same rules are enforced by migrations (balanced single-currency transactions checked at commit, append-only triggers, unique idempotency key and unique `reverses_id`).
- **Mock:** `testing/mocks/mockLedger.ts`. Both implementations pass `describeLedgerContract` (integration test in `tests/integration/ledger`).

Depends on: db, errors, money, types.
