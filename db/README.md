# db

Numbered SQL migrations in `migrations/` (`npm run db:migrate`, never edited once merged), the demo seed and reset. `npm run db:types` generates `src/db/schema.ts`. Money columns are `bigint` minor units of the row's currency; every money-moving table has a unique `idempotency_key`.

## Tables

| Table | Purpose |
|---|---|
| `accounts` | Customer and system accounts, each with one `currency` and a `kind` ([src/ledger/README.md](../src/ledger/README.md)) |
| `ledger_transactions`, `ledger_entries` | One transaction per posting (`reason`, `reverses_id`), with signed entries per account |
| `payments` | The instruction: rail, status, amount, debtor and creditor; `resends_payment_id` on a `resend_corrected` fix |
| `payment_events` | Every state change and rail message (accept, settle, reject with reason code, return) |
| `rail_event_inbox` | Rail events stored before they are applied ([src/payments/README.md](../src/payments/README.md)) |
| `cases` | One per failed or returned payment: status, route, evidence, `attempts`, lease |
| `proposals` | `source` (`rules`, `agent`, `human`), `status` (`open`, `approved`, `rejected`, `superseded`), action, params (tokens, not real values), reasoning, model, prompt version |
| `approvals` | One `approve` or `reject` per reviewer per proposal, with a note |
| `reversal_requests`, `reversal_approvals` | A request to reverse one `funding` posting and one decision per reviewer |
| `audit_log` | Every gateway decision, allowed or blocked, with the reason |
| `llm_calls` | Prompt version, model, latency, tokens, scrubbed input and output |
| `eval_runs`, `eval_results` | Scores per run and per case |

The diagram shows keys and the columns that explain each table; timestamps and counters left out.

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
    text transaction_id FK "the funding posting to reverse, one open request each"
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


Enforced in SQL, beyond the diagram:

- Ledger entries sum to zero per transaction, in one currency matching their accounts (at commit).
- `ledger_transactions`, `ledger_entries`, `payment_events`, `approvals`, `reversal_approvals`, `audit_log` and `llm_calls` reject `UPDATE`, `DELETE` and `TRUNCATE`. Balances are `SUM(amount)`.
- A reversal negates the original account by account and is never reversed; only a `reversal` has a `reverses_id`, always (`reversal_has_target`, `target_only_on_reversal`).
- A `reversal_requests` row names a `funding` posting, is never deleted and only closes (`open` → `posted` with a reversal of its own transaction, or `rejected`). The requester can't approve it (a trigger compares names as the gateway does); a rejection has a note.
- `payments.status` follows the lifecycle in [src/payments/README.md](../src/payments/README.md) (a trigger, migration 020, checked against `nextStatus` by an integration test).
- `currency_code` is a domain: `EUR` or `USDC`.
- No zero entries; unique idempotency keys; a referenced payment or case must exist.
- A payment's currency fits its rail (SEPA EUR, stablecoin USDC) and it debits a customer account in that currency. Debtor and creditor have a non-empty name and account; a network matches `partySchema`.
- A rejection in `approvals` has a non-blank note; a discarded inbox event has a reason.

Case statuses have no trigger: every case change is one conditional `UPDATE … WHERE status = $from`, and no money state depends on a case alone.

`eval_runs` has many `eval_results` (one per fixture, `run_id`); both append-only and unlinked to the rest.
