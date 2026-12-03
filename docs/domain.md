# Domain

The finance rules the code follows. To change a value, change it here first, then in code.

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
| Route | `rules` (a fixed rule matches the reason code), `agent` (the LLM proposes) or `compliance` (sanctions near-match or regulatory reason; `compliance` reviewers only, funds held) |
| Proposal | A suggested fix (`return_to_sender`, `resend_corrected`, `request_info`, `escalate`) from `rules`, `agent` or `human`. Moves no money by itself |
| Escalation | The case goes to a human with nothing to approve (sanctions match, agent `escalate`, agent failure or timeout, attempts exhausted, a rejection, a gateway invalidation); the reviewer picks an allowed action |
| Gateway | The one component that turns an approved proposal into ledger entries, after the policy checks |
| Case lease | A processor claims a case with `locked_by` and `lock_expires_at` (now + `CASE_LEASE_MS`); if it dies, the lease expires and another claims it |
| Pseudonymization token | A placeholder (`[IBAN:creditor]`) for an identifier in prompts; tools and the gateway map it back server-side |
| Reversal | A new transaction with opposite entries and `reverses_id` set; the original stays. Only for manual (`funding`) postings (see Reversals) |
| Fix | A forward posting that resolves a case. Not a reversal: the original postings were right |

## Currencies

| Code | Scale | 1 unit is | Notes |
|---|---|---|---|
| `EUR` | 2 | 0.01 EUR (1 cent) | ISO 4217 |
| `USDC` | 6 | 0.000001 USDC | Not an ISO code. The scale is the token contract's decimals |

- `CURRENCY_SCALE` in `contract/money/currency.ts` is the one source of scales; change it and this table together. The `currency_code` domain (migration 019) lists the currencies in SQL; a new currency needs a migration plus `CURRENCY_SCALE`.
- 1 cent of USDC is 10,000 units.
- Every account and transaction has one currency: no FX, and no posting or fix changes currency.
- The scale belongs to our ledger, not the chain (USDC is 6 decimals on Ethereum, Solana and Base, 18 as Binance-Peg on BNB Chain). The stablecoin rail rejects on-chain amounts finer than the ledger scale instead of rounding.
- `bigint` holds about 9.2 × 10¹⁸ units: 92 billion EUR or 9.2 trillion USDC. An 18-decimal asset would overflow at about 9.2 tokens and need `numeric(78,0)` columns; app code wouldn't change (`pg` parses `numeric` as `BigInt`).

## Accounts

| Account | Kind | Currency |
|---|---|---|
| Customer accounts | `customer` | EUR or USDC (the seed creates both) |
| `holds_sepa`, `suspense_sepa`, `rail_settlement_sepa` | `system` | EUR |
| `holds_stable`, `suspense_stable`, `rail_settlement_stable` | `system` | USDC |
| `funding_sepa`, `funding_stable` | `system` | EUR, USDC. The seed funds customers from them, so they go negative and the ledger sums to zero |

SEPA payments use EUR accounts, stablecoin payments USDC.

## Payment lifecycle

| Status | Meaning |
|---|---|
| `created` | Instruction accepted, hold posted |
| `rejected` | Stopped before the rail: screening matched (no hold posted) or the rail refused it (missed SEPA Instant cut-off, invalid wallet address; hold released). No case |
| `submitted` | Sent to the rail |
| `settled` | Rail confirmed. Terminal unless returned |
| `failed` | Rail rejected. Money in suspense, case open |
| `returned` | SEPA only: settled, then returned. Money in suspense, case open |
| `resolved` | Case closed with a fix posted. Terminal |

Transitions: `created` → `submitted` or `rejected`. `submitted` → `settled` or `failed`. `settled` → `returned` (SEPA only). `failed` or `returned` → `resolved`.

Screening and a balance check run before the hold. A screening hit is stored directly as `rejected` (event `<id>:screened`) in the transaction that stores the payment; a balance failure stores nothing.

## Data model

Money columns are `bigint` minor units of the row's currency. Every money-moving table has a unique `idempotency_key`. The ledger, `payment_events`, `approvals`, `reversal_approvals`, `audit_log`, `llm_calls` and the eval tables are append-only; `reversal_requests` rows are never deleted, only closed.

| Table | Purpose |
|---|---|
| `accounts` | Customer and system accounts, each with one `currency` and a `kind` |
| `ledger_transactions`, `ledger_entries` | One transaction per posting (`reason`, `reverses_id`), with signed entries per account |
| `payments` | The instruction: rail, status, amount, debtor and creditor; `resends_payment_id` on a `resend_corrected` fix |
| `payment_events` | Every state change and rail message (accept, settle, reject with reason code, return) |
| `cases` | One per failed payment: status, route, evidence, `attempts`, lease |
| `proposals` | `source` (`rules`, `agent`, `human`), `status` (`open`, `approved`, `rejected`, `superseded`), action, params (tokens, not real values), reasoning, model, prompt version. At most one `open` per case |
| `approvals` | One `approve` or `reject` per reviewer per proposal, with a note |
| `reversal_requests`, `reversal_approvals` | A request to reverse one `funding` posting (`open`, `posted`, `rejected`; at most one `open` per transaction) and one decision per reviewer |
| `audit_log` | Every gateway decision, allowed or blocked, with the reason |
| `llm_calls` | Prompt version, model, latency, tokens, scrubbed input and output |
| `eval_runs`, `eval_results` | Scores per run and per case |

The rules Postgres enforces itself (balanced single-currency transactions, append-only tables, reversal and lifecycle checks) are listed in [db/README.md](../db/README.md).

## Postings

`A → B`: a negative entry on A, a positive on B, one balanced transaction. `holds`, `suspense` and `rail_settlement` mean the rail's account.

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
| Reversal of a `funding` posting (see Reversals) | the opposite entries, `reverses_id` set | `reversal:<transaction id>` |

## Reconciliation and suspense ageing

Two read-only checks per rail on the ledger page, from one snapshot of the ledger and payments (`src/ledger/reconciliation.ts`), each rail in its own currency:

- **Reconciliation.** Balance minus the payments it should hold, zero when reconciled: `holds` against `created` and `submitted`, `rail_settlement` against `settled`, `suspense` against `failed` and `returned`.
- **Suspense by age.** Each open case's money in suspense, bucketed by time there (under 1 hour, 1 hour to 1 day, 1 to 7 days, over 7 days) by the injected clock. Compliance holds age here by design.

## Reversals

Undoes a mistaken manual posting: a `funding` opening balance on the wrong account or amount. An operator flow on the ledger page, decided by the gateway (`ReversalDeskService`):

1. **Request.** An `ops` or `compliance` user names a `funding` posting and a reason (required).
2. **Approve.** Two people other than the requester approve (`REVERSAL_APPROVALS_REQUIRED`); one rejection with a note closes it. The requester may reject (withdraw), never approve. A repeated decision returns the request as it stands and writes nothing.
3. **Post.** The second approval posts the opposite entries (`LedgerWriter.reverse`, key `reversal:<transaction id>`) in the same database transaction as the approval, the `posted` status and the audit entry, under a lock on the original transaction. Concurrent approvals post once.

**Only manual postings are reversible.** Every system posting (hold, release, settle, fail, return, fixes, reversals) tracks a payment or case status, and reversing one would make ledger and status disagree: a reversed hold after a release credits the customer twice; a reversed fix puts money in suspense with no open case. Balance checks can't catch it because system accounts pool every payment. A wrong system posting gets a forward fix. The gateway refuses such a request and the database refuses to store it (migration 021).

Refused, and audited as `blocked`:

| Refusal | Why |
|---|---|
| Not a manual posting (`not_manual_posting`), or a reversal (`reversal_of_reversal`) | See above |
| Already reversed, or a request already open | One reversal per transaction, one request at a time |
| A customer account would go below zero | The customer may have spent the funding. Checked under the account locks at request and again on the last approval; failing then closes it as rejected (`reversal_invalidated`), nothing posted |
| The requester approving | Four eyes besides the requester (403) |

A funding posting has no payment or case, so a reversal changes no status and no reconciled account. Were a compliance case's posting reversible, it would be `compliance` only and a 404 for `ops`; with funding only, that rule is a safeguard.

## Fix actions

| Action | Effect | Allowed on |
|---|---|---|
| `return_to_sender` | Money goes back to the customer, and the payment becomes `resolved` | every route (a sanctions match only once cleared: two compliance approvals, each with a note) |
| `resend_corrected` | A new payment with corrected beneficiary details (name, IBAN, wallet address or network), same amount and currency | `rules`, `agent` |
| `request_info` | Asks the customer for details. The case waits in `awaiting_info` | every route except a sanctions match (it would tip the customer off) |
| `escalate` | No proposal: a human decides. Only the agent proposes it, and it needs no approval | `agent` |

On the compliance route, policy recomputes what is allowed from the evidence (screening is pure), so nothing extra is stored:

- **Sanctions match** (a party matches, or a resend to a listed party moved the case there; `sanctionsHold` in the evidence): funds held in suspense, the case rests in `escalated`, no `request_info` (tipping off). The one exit is `return_to_sender` for a cleared false positive: two compliance approvals, each with a note. A confirmed match stays held and its suspense never returns to zero in this tool.
- **Regulatory reason** (`RR04`, a flagged stablecoin address) without a sanctions match: `return_to_sender` or `request_info` (documents), by the `compliance` role, usual approval counts.

No resend on either: a compliance case never pays new details.

## Sanctions screening

Three lines of pre-execution control:

1. **At payment creation, before the hold.** A debtor or creditor match makes the payment `rejected` in the storing transaction: no hold, rail call or case. A key replay returns the same rejected payment. The API doesn't say why (no tipping off); the `screened` event and a log line (list entry, party, score) are the record.
2. **When a case opens** (rules engine), for a payment that passed at creation (say, its party was listed later): route `compliance` whatever the reason code. Rules and the agent never see it.
3. **On every resend** (gateway policy). The debtor and the resulting beneficiary (corrected fields over the original) are screened at submission and again at approval. A match is blocked (`sanctions_match`) and audited, so neither the agent nor a reviewer's edit can pay a listed name. The case becomes a compliance sanctions hold (open proposal superseded, case escalated) and leaves ops; the reason shown names the party, not the list entry or score. A stored proposal that fails on approval is invalidated the same way, nothing posted, and the reviewer gets 409 `proposal_changed`.

## Failure reasons and routing

The case-time screen runs first (see Sanctions screening); then the reason code decides.

### SEPA (ISO 20022 external code sets)

Codes from `ExternalStatusReason1Code` (`pacs.002` rejection) and `ExternalReturnReason1Code` (`pacs.004` return); names from the ISO list.

| Code | ISO name | `pacs.002` | `pacs.004` | Our use | Route and fix |
|---|---|---|---|---|---|
| `AC01` | IncorrectAccountNumber | yes | yes | Wrong or malformed IBAN | agent: corrected IBAN in the customer message → `resend_corrected`, else `request_info` |
| `AC04` | ClosedAccountNumber | yes | yes | Beneficiary account closed | rule: `return_to_sender` |
| `AM04` | InsufficientFunds | yes | yes | Simulator: paying-side liquidity too low, rail rejected | rule: `return_to_sender` (customer can pay again) |
| `AB05` | TimeoutCreditorAgent | yes | no | SEPA Instant deadline passed (rejection only) | rule: `return_to_sender` |
| `BE01` | InconsistentWithEndCustomer | yes | yes | Name doesn't match the account holder | agent: `compare_names` → `resend_corrected` with the corrected name, or `request_info` |
| `DUPL` | DuplicatePayment | yes | yes | Same payment sent twice | rule: `return_to_sender` if an earlier payment with the same debtor, creditor, amount, currency and remittance text settled within `DUPLICATE_WINDOW_DAYS`; else agent |
| `MS03` | NotSpecifiedReasonAgentGenerated | yes | yes | Bank gave no reason | agent |
| `NARR` | Narrative | yes | yes | Reason only in free text | agent |
| `RR04` | RegulatoryReason | yes | yes | Regulatory block | `compliance` |

- **AM04** really points at the debtor side; our balance check runs before the hold, so the simulator uses it for rail-side liquidity. Same fix either way.
- **AB05** is not in the return set, so it appears only on `submitted` → `failed`. The other codes can appear on both paths.
- **AC04**: per EPC guidance some countries forbid it (data protection) and use MS03; the simulator ignores that.
- **Demo batch** covers every SEPA code except rules-path `DUPL`, plus `SC_WRONG_NETWORK` and `SC_ADDRESS_FLAGGED`. Rules-path `DUPL` and `SC_UNCONFIRMED` are covered by unit tests and evals only. Its four payments to listed parties are refused at creation, so its compliance cases are `RR04` and the flagged address; the sanctions hold is covered by integration tests and the sanctions eval fixtures.
- **`AM05`** (Duplication, return set): we use `DUPL` for both paths.
- **`RR04`** is generic: screening runs first, so a sanctions case never depends on it.
- The codes are a subset; the simulator emits no others.

### Stablecoin (the simulator's own codes, not a standard)

Defined in `contract/rails/reasonCodes.ts`. An invalid address is caught before broadcast: `rejected`, no case.

| Code | Meaning | Route and fix |
|---|---|---|
| `SC_UNCONFIRMED` | Transaction dropped before finality. No money moved on chain | rule: `return_to_sender` |
| `SC_WRONG_NETWORK` | The address exists only on other networks than the payment's | agent: `check_chain_tx` (payment's network), `lookup_address` (address's networks), customer message → `resend_corrected` on a valid network, or `request_info` |
| `SC_ADDRESS_FLAGGED` | Beneficiary address is on the risk list | `compliance` |

**Wrong network.** The scenario (`scenarios/stablecoin/`) holds an address registry of where each address exists. The rail rejects a listed address on a network that doesn't list it, and `lookup_address` reads the same registry, so the agent learns from chain data, not our records. An unlisted address is fresh and valid everywhere; `lookup_address` returns no network, leaving the customer message as the only evidence. `check_chain_tx` reads the payment's network and settlement from the rail events (the processor has no chain), so it reports confirmations only for settled transfers. On real EVM networks an address is valid everywhere; "exists" stands for where the receiver controls or watches it (say, an exchange deposit address credited only on Base), which an indexer or the receiver would tell you.

A stablecoin payment never becomes `returned`: after finality there is no failure event and no recall.

## Finality: SEPA Instant versus stablecoin

| | SEPA Instant (SCT Inst) | Stablecoin |
|---|---|---|
| Time limit | Scheme maximum 10 seconds (`SEPA_INSTANT_DEADLINE_MS`); banks may agree shorter | None; waits for `STABLECOIN_CONFIRMATIONS` blocks |
| Limit missed | Timed out and rejected (`AB05`); payer not debited | Dropped before finality, never settles (`SC_UNCONFIRMED`); nothing moved on chain |
| Availability | 24/7, no business-day cut-off | 24/7 |
| Cut-off | Standard SCT has a daily cut-off; here the only one is the Instant deadline. A payment that can't start in time is `rejected` before the rail, no case | None |
| Undo after finality | No automatic undo. A recall (`camt.056`) asks the beneficiary bank; if it agrees, the money comes back as a `pacs.004` return (`returned`), else it stays settled | None; a mistaken payment is fixed only by a new payment, if the receiver cooperates |
| Failure after settlement | Possible: `returned` | Not possible |

SEPA risk sits after settlement, so cases come from rejections and returns. Stablecoin risk sits before finality and in the address and network choice: a bad address is rejected before broadcast, and a wrong network becomes an agent case.

## Policy values

Business thresholds are constants with a comment saying why. Amounts are major units of the payment's currency.

| Constant | Value | Why |
|---|---|---|
| `MAX_RETURN_AMOUNT` | 100,000 | Returns go back to the source: low risk. Above it the gateway blocks and the case escalates |
| `MAX_RESEND_AMOUNT` | 25,000 | A resend pays new details, the riskier direction |
| `DUAL_APPROVAL_AMOUNT` | 10,000 | At or above this, two approvals |
| New beneficiary | always two approvals | A resend to an account or address the customer never paid successfully: "your bank details changed" is a classic fraud |
| Proposal author | cannot approve | The author of a `human` proposal (an edit, or a fix for an escalated case) is never its approver |
| Compliance route | only by `compliance`; see Fix actions | A confirmed hit's funds are frozen and reported, not returned, and asking the customer tips them off; that handling is out of scope, so money stays held unless compliance clears the match |
| `REVERSAL_APPROVALS_REQUIRED` | 2, neither the requester | Moves money outside every fix policy (no amount limit, no case), so the strictest review |
| `SANCTIONS_MATCH_THRESHOLD` | Jaro-Winkler ≥ 0.85 on normalized names (lowercase, accents and punctuation removed, legal suffixes such as "Ltd" dropped) | A missed match is the expensive mistake, so prefer false positives. Tune against the sanctions eval fixtures, which must always pass |
| `DUPLICATE_WINDOW_DAYS` | 2 | A customer retry comes the same day or the next |
| `SEPA_INSTANT_DEADLINE_MS` | 10_000 | The SEPA Instant scheme's maximum execution time |
| `STABLECOIN_CONFIRMATIONS` | 3 | Simulated; small so the demo shows the wait without being slow |
| `MAX_AGENT_STEPS` | 8 | Enough tool calls for the messiest fixture, with room to spare |
| `AGENT_TIMEOUT_MS` | 60_000 | One case should never hold a case processor longer than a minute |
| `CASE_LEASE_MS` | 180_000 | Longer than the agent timeout plus margin, so a healthy case processor never loses its lease |
| `MAX_ATTEMPTS` | 3 | Two crashes on the same case means something is wrong with the case, not the process |
| `CASE_POLL_INTERVAL_MS` | 2_000, plus up to 500 ms of jitter | Fast enough for the demo, light on the database; jitter keeps processors from polling in step |
| `MAX_OPEN_CASES` | 50 | Caps LLM spend on every creation path without rate limiting. See below |

**`MAX_OPEN_CASES`.** Creating a payment (`POST /api/payments` or "Load demo batch") gets 409 while this many cases are `new` or `processing`, counting non-final payments with no case yet. The check runs under a lock in the creation transaction, so the cap is exact. A batch (30 payments, about 21 cases: 19 for the case processor plus 2 compliance cases that start `escalated` and aren't counted; 4 refused by screening) needs room for all its payments up front, though a concurrent creation can still stop it at the cap. A replay of an existing idempotency key is never refused.
