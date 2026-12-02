# db

The Postgres schema: numbered SQL migrations in `migrations/` (applied by `npm run db:migrate`, never edited once merged), the demo seed and reset. `src/db/schema.ts` is generated from the database by `npm run db:types`. What each table means and the rules it enforces are in [docs/domain.md](../docs/domain.md) (Data model).

## Tables

Tables and foreign keys, drawn from `migrations/`. Only keys and the columns that explain a table are shown; timestamps and counters are left out.

[Open full size ↗](https://edubrovsky86.github.io/payment_ops_agent/database-tables.html)

```mermaid
erDiagram
  accounts {
    text id PK
    text kind "customer or system"
    currency_code currency "EUR or USDC"
  }
  ledger_transactions {
    text id PK
    text idempotency_key UK
    text reason
    text reverses_id FK,UK "the transaction it reverses"
    text payment_id FK
    text case_id FK
  }
  ledger_entries {
    bigint id PK
    text transaction_id FK
    text account_id FK
    bigint amount "signed minor units, never 0"
    currency_code currency
  }
  payments {
    text id PK
    text idempotency_key UK
    text rail "sepa or stablecoin"
    text status
    bigint amount "minor units"
    currency_code currency
    text debit_account_id FK
    text creditor_account
    text resends_payment_id FK "set on a resend_corrected fix"
  }
  payment_events {
    text id PK
    text payment_id FK
    text type
    text reason_code
  }
  rail_event_inbox {
    text id PK
    text payment_id "no foreign key: stored before it is applied"
    jsonb payload
  }
  cases {
    text id PK
    text payment_id FK,UK
    text status
    text route "rules, agent or compliance"
    jsonb evidence
    text locked_by "lease holder"
  }
  proposals {
    text id PK
    text case_id FK
    text source "rules, agent or human"
    text status "at most one open per case"
    text action
    jsonb params "tokens, not real values"
  }
  approvals {
    text id PK
    text proposal_id FK
    text reviewer "unique per proposal"
    text decision "approve or reject"
  }
  reversal_requests {
    text id PK
    text idempotency_key UK
    text transaction_id FK "the funding posting to reverse; one open request each"
    text requested_by
    text status "open, posted or rejected"
    text reversal_id FK,UK "the reversal, once posted"
  }
  reversal_approvals {
    text id PK
    text request_id FK
    text reviewer "unique per request, never the requester"
    text decision "approve or reject"
  }
  audit_log {
    text id PK
    text case_id FK
    text proposal_id FK
    text event
    text decision "allowed or blocked"
  }
  llm_calls {
    text id PK
    text case_id FK
    text model
    text prompt_version
  }

  accounts ||--o{ ledger_entries : "account_id"
  ledger_transactions ||--|{ ledger_entries : "transaction_id"
  ledger_transactions |o--o| ledger_transactions : "reverses_id"
  payments |o--o{ ledger_transactions : "payment_id"
  cases |o--o{ ledger_transactions : "case_id"
  accounts ||--o{ payments : "debit_account_id"
  payments |o--o{ payments : "resends_payment_id"
  payments ||--o{ payment_events : "payment_id"
  payments ||--o| cases : "payment_id"
  cases ||--o{ proposals : "case_id"
  proposals ||--o{ approvals : "proposal_id"
  ledger_transactions ||--o{ reversal_requests : "transaction_id"
  ledger_transactions |o--o| reversal_requests : "reversal_id"
  reversal_requests ||--o{ reversal_approvals : "request_id"
  cases |o--o{ audit_log : "case_id"
  proposals |o--o{ audit_log : "proposal_id"
  cases ||--o{ llm_calls : "case_id"
```

What the diagram can't show, enforced in SQL:
- A ledger transaction's entries sum to zero, in one currency that matches their accounts (checked at commit).
- `ledger_transactions`, `ledger_entries`, `payment_events`, `approvals`, `reversal_approvals`, `audit_log` and `llm_calls` are append-only: triggers reject `UPDATE`, `DELETE` and `TRUNCATE`. Balances are `SUM(amount)`, never stored.
- A reversal negates the original account by account and is never itself reversed. Only a `reversal` has a `reverses_id`, and it always has one (`reversal_has_target`, `target_only_on_reversal`).
- A `reversal_requests` row names a `funding` posting, is never deleted and only closes (`open` to `posted` with a reversal of its own transaction, or to `rejected`). Its requester cannot approve it, and a rejection has a note.
- `payments.status` changes only along the lifecycle in [src/payments/README.md](../src/payments/README.md) (a trigger).
- `currency_code` is a domain: `EUR` or `USDC`.

The eval tables stand alone: `eval_runs` (one row per run, with its scores) has many `eval_results` (one per fixture, `run_id` foreign key). Both are append-only.
