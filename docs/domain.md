# Domain

The finance rules the code follows: accounts, the payment lifecycle, what each rail failure means, which entries each step posts, and the policy values. [plan.md](plan.md) says how it is built. To change a value, change it here first, then in code.

## Concepts

- **Hold.** When a customer creates a payment, the amount moves from their account to a holds account, so it cannot be spent twice while the payment is in flight.
- **Suspense.** When a payment fails after leaving the hold, its money moves to a suspense account until someone decides where it goes. Every open case has money in suspense. Suspense is zero when every case is closed.
- **Settlement.** The rail confirms the payment. For SEPA that is the settlement message. For a stablecoin it is a fixed number of block confirmations (finality). After finality a stablecoin transfer cannot be recalled.
- **Return.** SEPA only: a payment that already settled can come back later from the beneficiary bank (for example, the account was closed).

## Currencies

| Code | Scale | 1 unit is | Notes |
|---|---|---|---|
| `EUR` | 2 | 0.01 EUR (1 cent) | ISO 4217 |
| `USDC` | 6 | 0.000001 USDC | Not an ISO code. The scale is the token contract's decimals |

- Amounts are `bigint` minor units of their currency (`MinorUnits`). 1 cent of USDC is 10,000 units.
- Every account has one currency. Every ledger transaction has one currency, equal to its accounts' currency. There is no foreign exchange, so no posting and no fix can change the currency.
- One formatting function turns minor units into display text using the scale.
- The scale belongs to the currency in our ledger, not to the chain. The same token can have different decimals on different chains (USDC has 6 on Ethereum, Solana and Base, but the Binance-Peg version on BNB Chain has 18). The stablecoin rail converts on-chain raw amounts to ledger minor units, and rejects any amount with digits finer than the ledger scale instead of rounding it.
- `bigint` columns hold up to about 9.2 × 10¹⁸ units: 92 billion EUR, or 9.2 trillion USDC at scale 6. That is enough for both currencies in scope. An 18-decimal asset (ETH and most ERC-20 tokens) would overflow at about 9.2 whole tokens; supporting one would mean `numeric(78,0)` columns, which fit any 256-bit on-chain amount. The application code stays the same, because JS `bigint` has no size limit and `pg` already parses `numeric` as `BigInt`.

## Accounts

| Account | Kind | Currency |
|---|---|---|
| Customer accounts | `customer` | EUR or USDC (the seed creates both) |
| `holds_sepa`, `suspense_sepa`, `rail_settlement_sepa` | `system` | EUR |
| `holds_stable`, `suspense_stable`, `rail_settlement_stable` | `system` | USDC |

SEPA payments use EUR accounts and stablecoin payments use USDC accounts.

## Payment lifecycle

| Status | Meaning |
|---|---|
| `created` | Instruction accepted, hold posted |
| `rejected` | Stopped before it reached the rail (for example, a missed SEPA Instant cut-off or an invalid wallet address). The hold is released. No case |
| `submitted` | Sent to the rail |
| `settled` | The rail confirmed it. Terminal unless returned |
| `failed` | The rail rejected it. Money is in suspense, and a case is open |
| `returned` | SEPA only: settled, then returned by the beneficiary bank. Money is in suspense, and a case is open |
| `resolved` | Its case closed with a fix posted. Terminal |

Transitions: `created` → `submitted` or `rejected`. `submitted` → `settled` or `failed`. `settled` → `returned` (SEPA only). `failed` or `returned` → `resolved`.

A balance check runs before the hold is posted, so a customer without enough funds never gets a payment in `created`.

## Postings

`A → B` moves the amount out of A and into B: a negative entry on A and a positive entry on B, in one balanced transaction. `holds` means the rail's holds account, and the same goes for `suspense` and `rail_settlement`.

| Step | Entries | Idempotency key |
|---|---|---|
| Payment created | customer → `holds` | `payment:<id>:hold` |
| Rejected before sending | `holds` → customer | `payment:<id>:release` |
| Settled | `holds` → `rail_settlement` | `payment:<id>:settle` |
| Failed on the rail | `holds` → `suspense` | `payment:<id>:fail` |
| Returned after settlement | `rail_settlement` → `suspense` | `payment:<id>:return` |
| Fix `return_to_sender` | `suspense` → customer | `proposal:<id>:post` |
| Fix `resend_corrected` | `suspense` → `holds` for a new payment (`resends_payment_id` points to the original), which then follows the normal lifecycle | `proposal:<id>:post` |
| `request_info`, `escalate` | none | - |
| Reversal of any posting | the opposite entries, `reverses_id` set | `reversal:<transaction id>` |

## Fix actions

| Action | Effect | Allowed on |
|---|---|---|
| `return_to_sender` | Money goes back to the customer, and the payment becomes `resolved` | every route |
| `resend_corrected` | A new payment with corrected beneficiary details (name, IBAN, wallet address or network), same amount and currency | `rules`, `agent` |
| `request_info` | Asks the customer for details. The case waits in `awaiting_info` | every route |
| `escalate` | No proposal: a human decides. Only the agent proposes it, and it needs no approval | `agent` |

## Failure reasons and routing

Screening runs first on every case: a sanctions near-match on any party sends the case to route `compliance`, whatever the reason code. Rules and the agent never see those cases.

### SEPA (ISO 20022 external status reason codes)

| Code | Meaning | Route and fix |
|---|---|---|
| `AC01` | Incorrect account number | agent: look for a corrected IBAN in the customer message, then `resend_corrected`, otherwise `request_info` |
| `AC04` | Closed account | rule: `return_to_sender` |
| `AM04` | Insufficient funds on the clearing side (in the simulator: the rail rejected for liquidity) | rule: `return_to_sender`, and the customer can pay again |
| `AB05` | Timeout at the creditor agent (SEPA Instant deadline passed) | rule: `return_to_sender` |
| `BE01` | Name does not match the account holder | agent: `compare_names`, then `resend_corrected` with the corrected name or `request_info` |
| `DUPL` | Duplicate payment | rule: `return_to_sender` when an earlier payment with the same debtor, creditor, amount, currency and remittance text settled within `DUPLICATE_WINDOW_DAYS`. Otherwise agent (ambiguous duplicate) |
| `MS03` | Reason not specified | agent |
| `NARR` | Reason given as free text | agent |
| `RR04` | Regulatory reason | `compliance` |

### Stablecoin (the simulator's own codes, not a standard)

Defined in `src/rails/reason-codes.ts`. An invalid address is caught before broadcast, which makes the payment `rejected` with no case.

| Code | Meaning | Route and fix |
|---|---|---|
| `SC_UNCONFIRMED` | Transaction dropped before finality. No money moved on chain | rule: `return_to_sender` |
| `SC_WRONG_NETWORK` | The address exists only on another network than the one the payment used | agent: `check_chain_tx` and the customer message, then `resend_corrected` on the right network or `request_info` |
| `SC_ADDRESS_FLAGGED` | Beneficiary address is on the risk list | `compliance` |

After finality there is no failure event and no recall, so a stablecoin payment never becomes `returned`.

## Policy values

Business thresholds are constants with a comment saying why (AGENTS.md section 7). Amounts are in major units of the payment's currency (EUR or USDC).

| Constant | Value | Why |
|---|---|---|
| `MAX_RETURN_AMOUNT` | 100,000 | Returns send money back where it came from, which is low risk. Above this, the gateway blocks the proposal and the case is escalated |
| `MAX_RESEND_AMOUNT` | 25,000 | A resend sends money to new details, the riskier direction |
| `DUAL_APPROVAL_AMOUNT` | 10,000 | At or above this, two approvals |
| New beneficiary | always two approvals | A resend to an account or address the customer has never paid successfully. "Your bank details changed" emails are a classic fraud pattern |
| Proposal author | cannot approve | Whoever created a `human` proposal (an edit, or a fix for an escalated case) cannot be one of its approvers |
| Compliance route | only `return_to_sender` and `request_info`, only by `compliance` | Real sanctions handling (freezing, reporting) is out of scope |
| `SANCTIONS_MATCH_THRESHOLD` | Jaro-Winkler ≥ 0.85 on normalized names (lowercase, accents and punctuation removed, legal suffixes such as "Ltd" dropped) | Prefer false positives: a missed match is the expensive mistake. Tune against the sanctions eval fixtures, which must pass every time |
| `DUPLICATE_WINDOW_DAYS` | 2 | A retry by the customer usually comes the same day or the next |
| `SEPA_INSTANT_DEADLINE_MS` | 10_000 | The SEPA Instant scheme's maximum execution time |
| `STABLECOIN_CONFIRMATIONS` | 3 | Simulated. Kept small so the demo shows the wait without being slow |
| `MAX_AGENT_STEPS` | 8 | Enough tool calls for the messiest fixture, with room to spare |
| `AGENT_TIMEOUT_MS` | 60_000 | One case should never hold a case processor longer than a minute |
| `CASE_LEASE_MS` | 180_000 | Longer than the agent timeout plus margin, so a healthy case processor never loses its lease |
| `MAX_ATTEMPTS` | 3 | Two crashes on the same case means something is wrong with the case, not the process |
| `CASE_POLL_INTERVAL_MS` | 2_000, plus up to 500 ms of jitter | Fast enough for the demo, light on the database |
| `MAX_OPEN_CASES` | 50 | "Load demo batch" is refused while this many cases are `new` or `processing`. A batch is about 30 cases, so this caps LLM spend without rate limiting |
