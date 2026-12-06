# ledger

The double-entry ledger. Balances are derived with `SUM` over entries, never stored.

- **Joins the caller's transaction.** Bound to an open transaction, ledger writes commit atomically with the caller's other writes; bound to the pool, each call is its own transaction.
- **Balanced, single currency.** Checked in code and again at commit by the database.
- **Idempotent.** A repeated key returns the original transaction, or throws `ConflictError` when the request differs. The keys are in the Postings table below.
- **Append-only.** A correction is a reversal linked to the original. A transaction is reversed once, and a reversal can't be reversed. Only the gateway's operator flow reverses, and only manual (`funding`) postings ([src/gateway/README.md](../gateway/README.md), Reversals); a wrong system posting is corrected by a fix.
- **The database enforces it too:** append-only triggers, unique idempotency key and `reverses_id`, no zero entries, a reversal that mirrors the original, and foreign keys for the payment and case a posting names.

## Accounts

| Account | Kind | Currency |
|---|---|---|
| Customer accounts | `customer` | EUR or USDC (the seed creates both) |
| `holds_sepa`, `suspense_sepa`, `rail_settlement_sepa` | `system` | EUR |
| `holds_stable`, `suspense_stable`, `rail_settlement_stable` | `system` | USDC |
| `funding_sepa`, `funding_stable` | `system` | EUR, USDC. The seed funds customers from them, so they go negative and the ledger sums to zero |

SEPA payments use EUR accounts, stablecoin payments USDC.

## Postings

`A → B`: a negative entry on A, a positive on B, one balanced transaction. `holds`, `suspense` and `rail_settlement` mean the rail's account. Each row is one `reason` value (`contract/ledger/ledger-enums.consts.ts`); stored values never change.

| Step | Entries | Idempotency key |
|---|---|---|
| Payment created | customer → `holds` | `payment:<id>:hold` |
| Refused by screening | none: no hold was posted | - |
| Rejected before sending | `holds` → customer | `payment:<id>:release` |
| Settled | `holds` → `rail_settlement` | `payment:<id>:settle` |
| Failed on the rail | `holds` → `suspense` | `payment:<id>:fail` |
| Returned after settlement | `rail_settlement` → `suspense` | `payment:<id>:return` |
| Fix `return_to_sender` | `suspense` → customer | `proposal:<id>:post` |
| Fix `resend_corrected` | `suspense` → `holds` for a new payment (`resends_payment_id` points to the original), which then follows the normal lifecycle | `proposal:<id>:post` |
| `request_info`, `escalate` | none | - |
| Demo opening balance | `funding_sepa` or `funding_stable` → customer (reason `funding`, seed only) | `seed:funding:<account>` |
| Reversal of a `funding` posting | the opposite entries, `reverses_id` set | `reversal:<transaction id>` |

Suspense is where money waits until a case decides its destination: zero when every case is closed.

## Reconciliation and suspense ageing

Two read-only checks per rail on the ledger page (`reconciliation/`), each rail in its own currency, from one repeatable-read snapshot of the ledger and payments, so a payment moving between reads isn't a false difference:

- **Reconciliation.** Balance minus the payments it should hold, zero when reconciled: `holds` against `created` and `submitted`, `rail_settlement` against `settled`, `suspense` against `failed` and `returned`.
- **Suspense by age.** Each open case's money in suspense, bucketed by time there (under 1 hour, 1 hour to 1 day, 1 to 7 days, over 7 days) by the injected clock. Compliance holds age here by design.
