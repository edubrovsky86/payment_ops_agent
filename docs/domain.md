# Domain

The terms the code and the UI use, and where each module's finance rules live. Each rule lives in its module's README, which Claude Code loads when it opens a file in that module. To change a rule or value, change it there first, then in code.

## Glossary

| Term | Meaning |
|---|---|
| Rail | A payment network: SEPA (EUR) or stablecoin (USDC), each simulated in `src/rails/` |
| Idempotency key | Sent with every money-moving write. Same key and content returns the first result; same key, different content is an error |
| Hold | On payment creation the amount moves to the rail's holds account, so it can't be spent twice in flight |
| Settlement | The rail confirms (SEPA settlement message, stablecoin finality); money moves `holds` → `rail_settlement` |
| Rejection | The rail refuses before settlement (`pacs.002`): payment `failed`, with a case. Refused before the rail (own validation or screening): `rejected`, no case |
| Return | SEPA only: a settled payment comes back (`pacs.004`); payment `returned` |
| Suspense | Where money waits until a case decides its destination. Zero when every case is closed |
| Case | The work item for a `failed` or `returned` payment, one per payment, with a status and a route |
| Evidence bundle | The case's stored facts (payment, rail events, account details, customer message). The agent sees it only as tokens |
| Route | `rules` (a fixed rule matches the reason code), `agent` (the LLM proposes) or `compliance` (sanctions or a regulatory reason) |
| Proposal | A suggested fix (`return_to_sender`, `resend_corrected`, `request_info`, `escalate`) from `rules`, `agent` or `human`. Moves no money by itself |
| Escalation | The case goes to a human with nothing to approve (sanctions match, agent `escalate`, agent failure or timeout, attempts exhausted, a rejection, a gateway invalidation); the reviewer picks an allowed action |
| Gateway | The one component that turns an approved proposal into ledger entries, after the policy checks |
| Case lease | A processor's time-limited claim on a case (`CASE_LEASE_MS`); if it dies, the lease expires and another claims it |
| Pseudonymization token | A placeholder (`[IBAN:creditor]`) for an identifier in prompts; tools and the gateway map it back server-side |
| Reversal | A new transaction with opposite entries, linked to the original, which stays. Only for manual `funding` postings |
| Fix | A forward posting that resolves a case. Not a reversal: the original postings were right |

## Where the rules live

| Topic | README |
|---|---|
| Currencies and scales | [contract/money](../contract/money/README.md) |
| Accounts, postings and their idempotency keys, reconciliation, suspense ageing | [src/ledger](../src/ledger/README.md) |
| Payment lifecycle, the open-case cap (`MAX_OPEN_CASES`) | [src/payments](../src/payments/README.md) |
| Case statuses and transitions | [src/cases](../src/cases/README.md) |
| Reason codes and routing | [src/rules](../src/rules/README.md) |
| Sanctions screening | [src/screening](../src/screening/README.md) |
| Fix actions, policy checks and limits, reversals | [src/gateway](../src/gateway/README.md), [reversals](../src/gateway/reversals/README.md) |
| Agent limits and tools | [src/agent](../src/agent/README.md) |
| Polling, leases and retries | [src/caseProcessor](../src/caseProcessor/README.md) |
| Finality: SEPA Instant versus stablecoin | [src/rails](../src/rails/README.md) |
| Wrong network and the address registry | [src/rails/stablecoinSim](../src/rails/stablecoinSim/README.md) |
| Tables and what SQL enforces | [db](../db/README.md) |
