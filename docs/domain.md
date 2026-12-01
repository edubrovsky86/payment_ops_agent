# Domain

The finance rules the code follows: accounts, the payment lifecycle, what each rail failure means, which entries each step posts, and the policy values. To change a value, change it here first, then in code.

## Glossary

Terms are in the order a payment meets them.

| Term | Meaning |
|---|---|
| Rail | A payment network the product sends money over. There are two: SEPA (EUR) and stablecoin (USDC). Each has a mock rail simulator in `src/rails/` |
| Minor units, scale | Every amount is a `bigint` count of the currency's smallest unit. The scale is the number of decimals: EUR 2, USDC 6. See Currencies |
| Idempotency key | A unique text sent with every money-moving write. A retry with the same key and the same content returns the first result and posts nothing twice. The same key with different content is an error |
| Hold | When a customer creates a payment, the amount moves from their account to the rail's holds account, so it cannot be spent twice while the payment is in flight |
| Settlement | The rail confirms the payment. For SEPA it is the settlement message. For a stablecoin it is finality. The money moves from `holds` to `rail_settlement` |
| Finality | The point after which a transfer cannot be undone by the network. SEPA Instant: the beneficiary bank has credited the account. Stablecoin: `STABLECOIN_CONFIRMATIONS` blocks. See Finality |
| Rejection | The rail refuses a payment before settlement (ISO 20022 `pacs.002` status report). With a case, the payment is `failed`. Before the rail (own validation or sanctions screening), the payment is `rejected` and has no case |
| Return | SEPA only: a payment that already settled comes back from the beneficiary bank (ISO 20022 `pacs.004`). The payment becomes `returned` |
| Suspense | Money that left the hold but has no final destination yet sits in the rail's suspense account until a case decides where it goes. Every open case has money in suspense, and suspense is zero when every case is closed |
| Case | The work item opened for a `failed` or `returned` payment. It has a status and a route. One case per payment |
| Evidence bundle | The facts stored on a case: the payment, its rail events, account details and any customer message. The agent sees it only as tokens |
| Route | Who handles a case: `rules` (a fixed rule matches the reason code), `agent` (the LLM investigates and proposes) or `compliance` (a sanctions near-match or a regulatory reason, handled by a `compliance` reviewer only, with the funds held) |
| Proposal | A fix suggested for a case (`return_to_sender`, `resend_corrected`, `request_info` or `escalate`), by `rules`, the `agent` or a `human`. A proposal moves no money by itself |
| Escalation | The case goes to a human with no proposal to approve: the sanctions screen matched, the agent proposed `escalate`, the agent failed or timed out, attempts ran out, a reviewer rejected a proposal, or the gateway invalidated one on approval. The reviewer then picks an allowed action |
| Screening | The deterministic sanctions check (`src/screening`): names fuzzy, wallet addresses exact. It runs at payment creation, again when a case opens, and on the beneficiary of every resend. See Sanctions screening |
| Sanctions hold | A sanctions match on the compliance route keeps its money in suspense and the customer is not contacted. The one exit is a return once compliance clears a false positive. Freezing and reporting a confirmed match are outside this tool |
| Approval | A reviewer's decision on a proposal. Every fix needs at least one. Two are needed at or above `DUAL_APPROVAL_AMOUNT` and for a new beneficiary |
| Gateway | The one component that turns an approved proposal into ledger entries, after the policy checks |
| Case lease | A case processor claims a case by setting `locked_by` and `lock_expires_at` (now + `CASE_LEASE_MS`). If the processor dies, the lease expires and another one can claim the case |
| Pseudonymization token | A stable placeholder (`[IBAN:creditor]`) that replaces an identifier in LLM prompts. Tools and the gateway map it back to the real value on the server |
| Reversal | A new transaction with the opposite entries and `reverses_id` pointing to the original. It undoes a posting that was a mistake, and the original stays in the ledger. No `UPDATE` or `DELETE` ever. Only a manual (`funding`) posting is reversed: an operator requests it and two other people approve it (see Reversals) |
| Fix | A new forward posting that resolves a case (`return_to_sender`, `resend_corrected`). It is not a reversal: the original postings were right. A payment that failed on the rail was correctly moved to suspense, and the fix moves it onward |

## Currencies

| Code | Scale | 1 unit is | Notes |
|---|---|---|---|
| `EUR` | 2 | 0.01 EUR (1 cent) | ISO 4217 |
| `USDC` | 6 | 0.000001 USDC | Not an ISO code. The scale is the token contract's decimals |

- The table matches `CURRENCY_SCALE` in `contract/money/currency.ts`, the one place that holds the scales; `formatMoney` and the amount parsers read it. Change a scale there and here together.
- In the database, the `currency_code` domain (migration 019) lists the currencies once, and every currency column uses it. Adding a currency means a new migration that changes the domain, plus `CURRENCY_SCALE`.
- 1 cent of USDC is 10,000 units.
- Every account and every ledger transaction has one currency, so there is no foreign exchange and no posting or fix can change the currency.
- The scale belongs to the currency in our ledger, not to the chain: USDC has 6 decimals on Ethereum, Solana and Base but 18 in the Binance-Peg version on BNB Chain. The stablecoin rail converts on-chain raw amounts to ledger minor units and rejects any amount finer than the ledger scale instead of rounding it.
- `bigint` columns hold about 9.2 × 10¹⁸ units: 92 billion EUR or 9.2 trillion USDC. An 18-decimal asset (ETH, most ERC-20 tokens) would overflow at about 9.2 whole tokens and would need `numeric(78,0)` columns. The application code would not change: JS `bigint` has no size limit and `pg` parses `numeric` as `BigInt`.

## Accounts

| Account | Kind | Currency |
|---|---|---|
| Customer accounts | `customer` | EUR or USDC (the seed creates both) |
| `holds_sepa`, `suspense_sepa`, `rail_settlement_sepa` | `system` | EUR |
| `holds_stable`, `suspense_stable`, `rail_settlement_stable` | `system` | USDC |
| `funding_sepa`, `funding_stable` | `system` | EUR, USDC. The demo seed funds the customer accounts from them (the opening balances), so they end up negative by the total funded and the sum of the whole ledger stays zero |

SEPA payments use EUR accounts and stablecoin payments use USDC accounts.

## Payment lifecycle

| Status | Meaning |
|---|---|
| `created` | Instruction accepted, hold posted |
| `rejected` | Stopped before it reached the rail: sanctions screening matched a party (no hold was posted), or the rail refused it (a missed SEPA Instant cut-off, an invalid wallet address; the hold is released). No case |
| `submitted` | Sent to the rail |
| `settled` | The rail confirmed it. Terminal unless returned |
| `failed` | The rail rejected it. Money is in suspense, and a case is open |
| `returned` | SEPA only: settled, then returned by the beneficiary bank. Money is in suspense, and a case is open |
| `resolved` | Its case closed with a fix posted. Terminal |

Transitions: `created` → `submitted` or `rejected`. `submitted` → `settled` or `failed`. `settled` → `returned` (SEPA only). `failed` or `returned` → `resolved`.

Sanctions screening and a balance check run before the hold is posted, so a payment to a listed party, or from a customer without enough funds, never gets to `created`. A screening hit is stored straight as `rejected` (event `<id>:screened`), in the transaction that stores the payment; a balance failure stores nothing.

## Data model

Money columns are `bigint` minor units of the row's currency. The ledger, `payment_events`, `approvals`, `reversal_approvals`, `audit_log`, `llm_calls` and the eval tables are append-only; `reversal_requests` rows are never deleted and only closed.

| Table | Purpose |
|---|---|
| `accounts` | Customer accounts (EUR and USDC) plus system accounts, one set per rail because every account has one currency: `holds_sepa`, `holds_stable`, `suspense_sepa`, `suspense_stable`, `rail_settlement_sepa`, `rail_settlement_stable`. Has `currency` and `kind` |
| `ledger_transactions` | One row per posting: id, `idempotency_key` (unique), `reason`, `reverses_id`, `created_at` |
| `ledger_entries` | Signed `amount` per account per transaction. Never updated or deleted |
| `payments` | Instruction, rail, status, amount, debtor and creditor (name, account and network columns), `idempotency_key` (unique), `resends_payment_id` (set when the payment is a `resend_corrected` fix) |
| `payment_events` | Every state change and every rail message (accept, settle, reject with reason code, return) |
| `cases` | One per failed payment (unique `payment_id`): status, route (`rules`, `agent` or `compliance`), evidence, `attempts`, `locked_by`, `lock_expires_at` (the lease used by case processors) |
| `proposals` | Fix proposed by rules, the agent or a human: `source` (`rules`, `agent`, `human`), `status` (`open`, `approved`, `rejected`, `superseded`), action, params (with tokens, not real values), reasoning, author, model and prompt version. At most one `open` proposal per case |
| `approvals` | Proposal, reviewer, decision (`approve` or `reject`), timestamp, note. One per reviewer per proposal |
| `reversal_requests` | A request to reverse one `funding` posting: `requested_by`, `reason`, `status` (`open`, `posted`, `rejected`), `reversal_id` once posted, `idempotency_key` (unique). At most one `open` per transaction |
| `reversal_approvals` | Request, reviewer, decision (`approve` or `reject`), note. One per reviewer per request |
| `audit_log` | Every gateway decision, allowed or blocked, with the reason |
| `llm_calls` | Prompt version, model, latency, tokens, scrubbed input and output |
| `eval_runs`, `eval_results` | Scores per run and per case |

### Ledger rules enforced in SQL

- A **deferred constraint trigger** checks that a transaction's entries sum to zero and all have one currency, equal to their accounts' currency. An unbalanced or mixed-currency transaction fails at commit, so no posting can convert currencies.
- **Triggers** reject `UPDATE`, `DELETE` and `TRUNCATE` on `ledger_transactions` and `ledger_entries`.
- A unique index on `idempotency_key` makes a repeated request return the original result instead of posting twice.
- An entry is never zero. A transaction that names a payment or a case must name a real one.
- A reversal must negate the original account by account (checked at commit), and a reversal is never itself reversed. A `reversal` row has a `reverses_id` (`reversal_has_target`) and no other reason has one (`target_only_on_reversal`), migration 021.
- A reversal request names a `funding` posting, only closes (`open` to `posted` or `rejected`, nothing else about it changes), and a posted one names a reversal of its own transaction. Its requester never approves it (a trigger compares names as the gateway does), and a rejection has a note.
- Balances are derived (`SUM(amount)` per account), never stored and edited.

### Payment and review rules enforced in SQL

- A payment's currency fits its rail (SEPA in EUR, the stablecoin rail in USDC), and it debits a customer account in that currency.
- A payment's debtor and creditor have a non-empty name and account; a network matches the `partySchema` format.
- A payment's status changes only along the lifecycle above (a trigger, migration 020, with the same steps as `nextStatus` in `paymentLifecycle.ts`; an integration test checks the two agree). Case statuses aren't checked this way: every case change is a conditional `UPDATE … WHERE status = $from` in one place, and no money state depends on a case alone.
- A rejection in `approvals` has a non-blank note. A discarded inbox event has a reason.

## Postings

`A → B` moves the amount out of A and into B: a negative entry on A and a positive entry on B, in one balanced transaction. `holds` means the rail's holds account, and the same goes for `suspense` and `rail_settlement`.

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
| Demo opening balance | `funding_sepa` or `funding_stable` → customer (reason `funding`, written by the seed only) | `seed:funding:<account>` |
| Reversal of a `funding` posting (see Reversals) | the opposite entries, `reverses_id` set | `reversal:<transaction id>` |

## Reconciliation and suspense ageing

The ledger page shows two read-only checks per rail, computed from the ledger and the payments tables in one snapshot (`src/ledger/reconciliation.ts`):

- **Reconciliation.** Each system account's balance against the payments it should hold: `holds` against `created` and `submitted` payments, `rail_settlement` against `settled`, and `suspense` against `failed` and `returned` (the open cases). The difference is balance minus payments, and zero means reconciled. Each rail is checked in its own currency.
- **Suspense by age.** The money of each open case in suspense, bucketed by how long it has sat there (under 1 hour, 1 hour to 1 day, 1 to 7 days, over 7 days), measured against the injected clock. A compliance hold stays in suspense by design and shows up here as it ages.

## Reversals

A reversal undoes a manual posting that was a mistake: an opening balance (`funding`) on the wrong account or of the wrong amount. It is an operator flow on the ledger page, decided by the gateway (`ReversalDesk`, `src/gateway`):

1. **Request.** An `ops` or `compliance` user asks for a `funding` posting to be reversed and says why (required).
2. **Approve.** Two people other than the requester approve (`REVERSAL_APPROVALS_REQUIRED`); one rejection with a note closes the request. The requester may reject (withdraw) but never approve. A reviewer repeating their decision gets the request as it stands and nothing is written twice.
3. **Post.** The second approval posts the opposite entries with `LedgerWriter.reverse` under `reversal:<transaction id>`, in the same database transaction as the approval, the request's `posted` status and the audit entry, under a lock on the original transaction's row. Concurrent approvals post once.

**Only manual postings are reversible.** Every system posting (hold, release, settle, fail, return, the fixes, a reversal) follows a payment's or a case's status, and reconciliation and the suspense rule compare the two. Reversing one would make the ledger disagree with a status: a rejected payment's hold reversed after its release credits the customer twice, and a reversed fix puts money back in suspense with no open case. A balance check on `holds`, `suspense` or `rail_settlement` cannot catch that, because those accounts pool every payment's money. A wrong system posting is corrected by a forward fix, as today. The gateway refuses the request and the database refuses to store it (migration 021).

Refused, and audited as `blocked`:

| Refusal | Why |
|---|---|
| Not a manual posting (`not_manual_posting`), or a reversal (`reversal_of_reversal`) | See above |
| Already reversed, or a request already open | A transaction is reversed once, through one request at a time |
| A customer account would go below zero | Reversing a funding takes the money back from the customer, who may have spent it. Checked under the account locks when the request is made and again on the last approval; a request that no longer passes then is closed as rejected by the gateway (`reversal_invalidated`) and nothing is posted |
| The requester approving | Four eyes besides the requester (403) |

A funding posting belongs to no payment or case, so a reversal changes no payment or case status and no reconciled account. A posting of a compliance case would be `compliance` only and a 404 for `ops`, as the case is; with funding only, that rule is a safeguard.

## Fix actions

| Action | Effect | Allowed on |
|---|---|---|
| `return_to_sender` | Money goes back to the customer, and the payment becomes `resolved` | every route (a sanctions match only once cleared: two compliance approvals, each with a note) |
| `resend_corrected` | A new payment with corrected beneficiary details (name, IBAN, wallet address or network), same amount and currency | `rules`, `agent` |
| `request_info` | Asks the customer for details. The case waits in `awaiting_info` | every route except a sanctions match (it would tip the customer off) |
| `escalate` | No proposal: a human decides. Only the agent proposes it, and it needs no approval | `agent` |

**What the compliance route allows depends on why the case is there.** Policy recomputes it from the evidence (screening is pure), so nothing extra is stored for a case opened on compliance:

- **Sanctions match** (screening matches a party of the payment, or a resend to a listed party moved the case there, marked `sanctionsHold` in the evidence): the funds are held in suspense and the customer is not contacted, so there is no `request_info` (tipping off). "Hold" is the case's resting state (`escalated`), not a separate action. The one exit is `return_to_sender` for a match compliance has cleared as a false positive: two compliance approvals, each with a note saying why. Freezing and reporting a confirmed match are out of scope, so a confirmed match stays held and its suspense does not return to zero in this tool.
- **Regulatory reason** (`RR04`, a flagged stablecoin address) with no sanctions match: `return_to_sender` or `request_info` (asking for documents), proposed and approved by the `compliance` role, with the usual approval counts.

No resend on either: a compliance case never pays new details.

## Sanctions screening

Screening is a pre-execution control on every outgoing payment, with three lines:

1. **At payment creation, before the hold.** A match on the debtor or the creditor makes the payment `rejected` in the transaction that stores it: no hold, no rail call, no case. A replay of the idempotency key returns the same rejected payment. The API answers `rejected` without saying why (no tipping off); the `screened` event and a log line with the list entry, party and score are the record.
2. **When a case opens** (the rules engine), as a second line for a payment that passed at creation (for example one created before its party was listed): the case goes to route `compliance`, whatever the reason code. Rules and the agent never see those cases.
3. **On every resend** (gateway policy). A `resend_corrected` is a new outgoing payment, so the debtor and the resulting beneficiary (the corrected name, account and network over the original) are screened when the proposal is submitted and again when it is approved. A match is blocked (`sanctions_match`) and audited, so neither the agent nor a reviewer's edit can send money to a listed name. A blocked resend moves the case to the compliance route as a sanctions hold (any open proposal superseded, the case escalated), so ops no longer sees it; the reason shown names the party, not the list entry or the score. A stored proposal that no longer passes on approval is invalidated the same way: rejected, the case held, the block audited, nothing posted. The reviewer gets a 409 `proposal_changed` and reloads the case.

## Failure reasons and routing

The case-time screen runs first on every case (see Sanctions screening); then the reason code decides.

### SEPA (ISO 20022 external code sets)

The codes come from two ISO 20022 external code sets: `ExternalStatusReason1Code` (used in a `pacs.002` status report, a rejection) and `ExternalReturnReason1Code` (used in a `pacs.004` return). The meanings below were checked against both sets. Official names come from the ISO list; the definitions are paraphrased.

| Code | Official name | Official meaning | `pacs.002` | `pacs.004` | Our use | Route and fix |
|---|---|---|---|---|---|---|
| `AC01` | IncorrectAccountNumber | Account number is invalid or missing (return set: its format is not correct) | yes | yes | Wrong or malformed IBAN | agent: look for a corrected IBAN in the customer message, then `resend_corrected`, otherwise `request_info` |
| `AC04` | ClosedAccountNumber | Account number has been closed on the bank of account's books | yes | yes | Beneficiary account closed | rule: `return_to_sender` |
| `AM04` | InsufficientFunds | Funds available to cover the amount are insufficient | yes | yes | Simulator interpretation: the paying side had too little liquidity, so the rail rejected | rule: `return_to_sender`, and the customer can pay again |
| `AB05` | TimeoutCreditorAgent | Transaction stopped due to timeout at the creditor agent | yes | no | SEPA Instant deadline passed. Only appears as a rejection, never as a return | rule: `return_to_sender` |
| `BE01` | InconsistentWithEndCustomer | Identification of the end customer is not consistent with the account number, organisation ID or private ID | yes | yes | Name does not match the account holder | agent: `compare_names`, then `resend_corrected` with the corrected name or `request_info` |
| `DUPL` | DuplicatePayment | Payment is a duplicate of another payment | yes | yes | Same payment sent twice | rule: `return_to_sender` when an earlier payment with the same debtor, creditor, amount, currency and remittance text settled within `DUPLICATE_WINDOW_DAYS`. Otherwise agent (ambiguous duplicate) |
| `MS03` | NotSpecifiedReasonAgentGenerated | Reason has not been specified by the agent | yes | yes | Bank gave no reason | agent |
| `NARR` | Narrative | Reason is given as free text in the additional reason information | yes | yes | The reason is only in the text, so the agent reads it | agent |
| `RR04` | RegulatoryReason | Regulatory reason | yes | yes | A regulatory block | `compliance` |

- **AM04 is about the paying side.** In a real flow it usually points to the debtor's account or bank. Our balance check already runs before the hold, so the simulator uses AM04 for a rail-side liquidity rejection. The fix is the same either way: the money goes back and the customer can pay again.
- **AB05 is rejection only.** It is not in the return set, so the simulator emits it only on `submitted` → `failed`, never on `settled` → `returned`. The other SEPA codes can appear on both paths.
- **AC04 in real SEPA flows.** EPC guidance says some countries do not allow AC04 for data-protection reasons and use MS03 instead. The simulator ignores that restriction.
- **Demo batch coverage.** The batch produces every SEPA code except the rules path of `DUPL`, plus `SC_WRONG_NETWORK` and `SC_ADDRESS_FLAGGED`. The rules-path `DUPL` and `SC_UNCONFIRMED` are covered by unit tests and the evals only. Its four payments to listed parties are refused by screening at creation, so the batch shows no sanctions-match compliance case in the UI: its compliance cases are `RR04` and the flagged address. The sanctions hold is covered by the integration tests and the sanctions eval fixtures.
- **`DUPL` and `AM05`.** The return set also has `AM05` (Duplication). We use `DUPL` for both paths.
- **`RR04` is generic.** The sanctions screen runs before any reason code, so a sanctions case never depends on RR04.
- The codes above are a subset. The simulator does not emit the many other codes in these sets.

### Stablecoin (the simulator's own codes, not a standard)

Defined in `contract/rails/reasonCodes.ts`. An invalid address is caught before broadcast, which makes the payment `rejected` with no case.

| Code | Meaning | Route and fix |
|---|---|---|
| `SC_UNCONFIRMED` | Transaction dropped before finality. No money moved on chain | rule: `return_to_sender` |
| `SC_WRONG_NETWORK` | The address exists only on other networks than the one the payment used | agent: `check_chain_tx` (the network the payment used), `lookup_address` (the networks the address exists on) and the customer message, then `resend_corrected` on a network the address exists on, or `request_info` |
| `SC_ADDRESS_FLAGGED` | Beneficiary address is on the risk list | `compliance` |

**What the agent sees for a wrong network.** The simulator's scenario (`scenarios/stablecoin/`) holds an address registry: the addresses that exist on each network. The rail rejects a payment to a listed address on a network that does not list it, and `lookup_address` reads the same registry, so the agent learns where the address does exist from chain data, not from our own records. An unlisted address is a fresh one, valid on every network; `lookup_address` returns no network for it, and the customer message is then the only evidence. `check_chain_tx` reads the payment's network and whether it settled from the rail events in the payment tables (the case processor has no chain), so it reports confirmations only for a settled transfer. On real EVM networks an address is valid everywhere; "exists" stands for where the receiver controls or watches it (an exchange deposit address credited only on Base), which a real reader would get from an indexer or the receiver.

After finality there is no failure event and no recall, so a stablecoin payment never becomes `returned`.

## Finality: SEPA Instant versus stablecoin

| | SEPA Instant (SCT Inst) | Stablecoin |
|---|---|---|
| Time limit | The scheme's maximum execution time is 10 seconds (`SEPA_INSTANT_DEADLINE_MS`). Banks may agree a shorter target | None. Waits for `STABLECOIN_CONFIRMATIONS` blocks |
| If the limit is missed | The payment is timed out and rejected (`AB05`). The payer's money is not taken | A transaction dropped before finality never settles (`SC_UNCONFIRMED`). No money moved on chain |
| Availability | 24/7, every day, so there is no business-day cut-off | 24/7 |
| Cut-off | Standard SEPA credit transfers have a daily cut-off. In this product the only cut-off is the Instant deadline above. A payment that cannot start in time is `rejected` before the rail with no case | None |
| Undo after finality | There is no automatic undo. The scheme has a recall request (`camt.056`), which asks the beneficiary bank to return the money. If it agrees, the money comes back as a `pacs.004` return, and the payment becomes `returned`. If not, it stays settled | None. A transfer cannot be recalled, and no failure event follows. A mistaken stablecoin payment is fixed only by a new payment, if the receiver cooperates |
| Failure after settlement | Possible: `returned` | Not possible: a stablecoin payment never becomes `returned` |

Both rails therefore differ in where risk sits. For SEPA, the risk is in the minutes and days after settlement, so cases come from rejections and returns. For stablecoin, all the risk is before finality and in the choice of address and network, which is why a bad address is rejected before broadcast, and a wrong network becomes a case where the agent compares the network the payment used with the networks the address exists on.

## Policy values

Business thresholds are constants with a comment saying why (project coding rules). Amounts are in major units of the payment's currency (EUR or USDC).

| Constant | Value | Why |
|---|---|---|
| `MAX_RETURN_AMOUNT` | 100,000 | Returns send money back where it came from, which is low risk. Above this, the gateway blocks the proposal and the case is escalated |
| `MAX_RESEND_AMOUNT` | 25,000 | A resend sends money to new details, the riskier direction |
| `DUAL_APPROVAL_AMOUNT` | 10,000 | At or above this, two approvals |
| New beneficiary | always two approvals | A resend to an account or address the customer has never paid successfully. "Your bank details changed" emails are a classic fraud pattern |
| Proposal author | cannot approve | Whoever created a `human` proposal (an edit, or a fix for an escalated case) cannot be one of its approvers |
| Compliance route | only by `compliance`. Sanctions match: hold, the one exit a `return_to_sender` with two approvals and a note on each. Regulatory: `return_to_sender` or `request_info` | Returning a confirmed hit's funds is usually wrong (they are frozen and reported) and asking the customer tips them off; real sanctions handling is out of scope, so the money stays held unless compliance clears the match |
| `REVERSAL_APPROVALS_REQUIRED` | 2, neither the requester | A reversal moves money outside every fix policy (no amount limit, no case), so it gets the strictest review the gateway has |
| `SANCTIONS_MATCH_THRESHOLD` | Jaro-Winkler ≥ 0.85 on normalized names (lowercase, accents and punctuation removed, legal suffixes such as "Ltd" dropped) | Prefer false positives: a missed match is the expensive mistake. Tune against the sanctions eval fixtures, which must pass every time |
| `DUPLICATE_WINDOW_DAYS` | 2 | A retry by the customer usually comes the same day or the next |
| `SEPA_INSTANT_DEADLINE_MS` | 10_000 | The SEPA Instant scheme's maximum execution time |
| `STABLECOIN_CONFIRMATIONS` | 3 | Simulated. Kept small so the demo shows the wait without being slow |
| `MAX_AGENT_STEPS` | 8 | Enough tool calls for the messiest fixture, with room to spare |
| `AGENT_TIMEOUT_MS` | 60_000 | One case should never hold a case processor longer than a minute |
| `CASE_LEASE_MS` | 180_000 | Longer than the agent timeout plus margin, so a healthy case processor never loses its lease |
| `MAX_ATTEMPTS` | 3 | Two crashes on the same case means something is wrong with the case, not the process |
| `CASE_POLL_INTERVAL_MS` | 2_000, plus up to 500 ms of jitter | Fast enough for the demo, light on the database |
| `MAX_OPEN_CASES` | 50 | Creating a payment (`POST /api/payments` or "Load demo batch") is refused with 409 while this many cases are `new` or `processing`, plus payments that are not final and have no case yet. It caps LLM spend on every creation path without rate limiting. The check runs under a lock in the creation transaction, so the cap is exact. A batch (30 payments, about 21 cases: 19 for the case processor, plus 2 compliance cases that start `escalated` and are not counted; 4 payments to listed names are refused by screening at creation) also needs room for all its new payments up front; a concurrent creation can still use that room up and stop the batch at the cap. A replay of an existing idempotency key is never refused |
