# Schema refactor plan

Started 2026-12-01. Status: done. 013–016, then 019 and 020 for the two *Do later* items (017 and 018 are reserved for T3.1 and T3.2 in `docs/tasks.md`). Goal: the database enforces what the app already assumes, and every query has the index it needs. No behaviour changes. Migrations 001–008 stay as they are (they're immutable); every change is a new migration, numbered from 013 because the review follow-up build (`docs/tasks.md`) has reserved 009–012, with `src/db/schema.ts` regenerated in the same commit.

## Findings

Ordered by risk to money and data.

| # | Finding | Where | Effect |
|---|---|---|---|
| 1 | Debtor and creditor are `jsonb`, but one of them is queried. The database can't require a name or an account, and the new-beneficiary check filters on `creditor ->> 'account'` with no index | `004_payments.sql:13`, `case-evidence.repository.ts:92` | A malformed party is accepted. The check that decides two approvals scans every payment. Personal data is hidden in a blob |
| 2 | A payment's currency isn't tied to its rail or to its debited account | `004_payments.sql` | A SEPA payment in USDC, or a hold on an account in another currency, is stopped only by the app (`payment-request.ts:31`) |
| 3 | `ledger_transactions.case_id` has no foreign key. It was a soft reference until `cases` existed, then never tightened, unlike `payment_id` | `002_ledger.sql:16`, `004_payments.sql:42` | A posting can name a case that doesn't exist |
| 4 | `ledger_transactions.case_id` and `payment_id` have no index | `ledger.repository.ts:94` and `:108` | The case page's transactions, and the join that matches postings to cases, scan the whole ledger |
| 5 | `payment_events` and `approvals` aren't append-only, unlike the ledger, `audit_log` and `llm_calls` | `004`, `005` | Payment history and maker-checker evidence could be edited or deleted. No code updates them today |
| 6 | A reject approval can have no note | `005_cases.sql`, `approvals` | The gateway requires a note, but the database doesn't |
| 7 | A ledger entry can be zero | `002_ledger.sql`, `ledger_entries.amount` | A transaction can be padded with meaningless entries |
| 8 | A discarded inbox event can have no reason | `004_payments.sql`, `rail_event_inbox` | An operator sees a discard without knowing why |
| 9 | The recovery queries have no index | `payment.repository.ts:54,66` | Recovery scans all payments on every run |
| 10 | A reversal isn't checked to mirror the transaction it reverses | `003_ledger_triggers.sql` | A wrong reversal balances (it sums to zero) but doesn't undo the original |
| 11 | Payment and case statuses can change to any value. Only the app's conditional updates enforce the lifecycle | `004`, `005` | A bad update could, for example, move a payment from `settled` back to `created` |
| 12 | The currency list `('EUR', 'USDC')` is repeated in three `CHECK`s | `001`, `002`, `004` | Adding a currency means finding every copy |

**`jsonb` that stays.** These are documents read and written whole, never filtered, and parsed with Zod at the boundary:
- `cases.evidence` (a snapshot)
- `proposals.params` (its shape depends on the action)
- `rail_event_inbox.payload`
- `llm_calls.scrubbed_*`
- `eval_results.outcome` and `grades`, and `eval_runs.by_category`

**Not changing:**
- `text` ids instead of `uuid`
- `text` with a `CHECK` instead of Postgres enums: a `CHECK` is easier to change in a migration
- the hyphenated eval scenario tags (`mock-competent`), which are stored data

## Migrations

### `013_payment_parties.sql` (finding 1), with code changes

- Add `debtor_name`, `debtor_account`, `creditor_name` and `creditor_account` (`text`, non-empty), and `debtor_network` and `creditor_network` (nullable, same pattern as `NETWORK_PATTERN`; `partySchema` allows a network on either party).
- Copy the data in from the `jsonb` columns, then set the columns `NOT NULL` and drop `debtor` and `creditor`.
- Add an index on `(debit_account_id, creditor_account)`, which the new-beneficiary query filters on.
- Code: the payment, resend and case-evidence repositories map the columns to and from `Party`. `Party` and the API don't change. Rewrite the new-beneficiary query on the new column.

### `014_payment_integrity.sql` (findings 2 and 9)

- `CHECK ((rail = 'sepa') = (currency = 'EUR'))`: there are two rails and two currencies, so this pins each rail to its currency.
- A trigger requiring `debit_account_id` to be a `customer` account in the payment's currency.
- Partial indexes for recovery:
  - `(created_at) WHERE status = 'created'`
  - `(created_at) WHERE status IN ('failed', 'returned') AND case_opened_at IS NULL`

### `015_ledger_integrity.sql` (findings 3, 4, 7 and 10)

- A foreign key from `ledger_transactions.case_id` to `cases`.
- Indexes on `ledger_transactions (case_id)` and `(payment_id)`.
- `CHECK (amount <> 0)` on `ledger_entries`.
- Extend the deferred balance trigger: a `reversal` must have exactly the entries of the transaction it reverses, negated, account by account.

### `016_append_only_history.sql` (findings 5, 6 and 8)

- Append-only triggers on `payment_events` and `approvals`, built the same way as the `audit_log` triggers.
- `CHECK (decision = 'approve' OR note IS NOT NULL)` on `approvals`.
- `CHECK ((discarded_at IS NULL) = (discard_reason IS NULL))` on `rail_event_inbox`.

### Do later, decided after the four above: `019_currency_domain.sql` and `020_payment_lifecycle.sql`

- **Finding 11, lifecycle triggers.** A trigger per table that allows only the transitions in the code's transition tables (`case-transitions.ts`, and the payment lifecycle). It duplicates those tables in SQL, so the integration tests must check that the two agree. Worth it for `payments` (money state). For `cases`, the conditional updates are probably enough. **Done for payments only** (020): the trigger allows the steps of `nextStatus`, and `tests/integration/payments/payment-lifecycle-database.test.ts` tries every status pair on both rails against the code. Cases keep their conditional updates.
- **Finding 12, a currency domain.** `CREATE DOMAIN currency_code` and switch the three columns to it. Small, but it touches the ledger tables. **Done** (019): `accounts`, `ledger_entries` and `payments` use the domain, and the three old `CHECK`s are dropped. The payments debit-account trigger (014) names the column, so 019 recreates it around the type change. The generated `src/db/schema.ts` doesn't change (the domain is `text`).

## Rules for every migration

- **Existing databases** (local, Heroku): before adding a constraint, run its check as a `SELECT` against the seeded demo database. Where old rows could fail, add the constraint `NOT VALID`, then validate it.
- **Tests:** each new constraint or trigger gets an integration test showing it rejects the bad write, next to the existing ones in `tests/integration/{payments,ledger,cases}`. Unit tests don't change, apart from the repository mappings in step 013.
- **Docs:** update `docs/domain.md` (the payment data) and the module READMEs where they describe a table.

## How it runs

Sequential: each migration regenerates the shared `src/db/schema.ts`, and 013–015 touch core payment and ledger code. One commit per migration, in the order above. Each commit passes all the gates, including integration and Playwright, and gets an independent `review-invariants` review before it's committed.

Size: 013 is about half a day; 014–016 are about two hours each. Archived to `docs/archive/2026-12-01-schema-refactor/` when done.
