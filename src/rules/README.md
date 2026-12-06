# rules

The deterministic rules engine, pure over an `EvidenceBundle`, following the reason-code tables below. It returns a rule proposal, a route to the agent, or a route to compliance, each with a reason.

- **Screening first**, as a second line after the creation-time screen (it catches a party listed after the payment was created). A sanctions match, a compliance-class reason code or a case already on the compliance route never yields a rule proposal.
- **Well-understood codes** get a high-confidence fix. A duplicate-payment code does only when an identical earlier payment settled within `DUPLICATE_WINDOW_DAYS` (2: a customer retry comes the same day or the next). Everything else, a missing reason code included, goes to the agent.
- **The failure reason** is the evidence's failure code, else the latest failed, rejected or returned event with a code.

## SEPA reason codes

ISO 20022 codes from `ExternalStatusReason1Code` (`pacs.002` rejection) and `ExternalReturnReason1Code` (`pacs.004` return), defined in `contract/rails/reason-codes.ts`. Stored and transmitted codes never change.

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
- **`AM05`** (Duplication, return set): we use `DUPL` for both paths.
- **`RR04`** is generic: screening runs first, so a sanctions case never depends on it.
- The codes are a subset; the simulator emits no others.
- **Demo batch** covers every SEPA code except rules-path `DUPL`, plus `SC_WRONG_NETWORK` and `SC_ADDRESS_FLAGGED`. Rules-path `DUPL` and `SC_UNCONFIRMED` are covered by unit tests and evals only. Its four payments to listed parties are refused at creation, so its compliance cases are `RR04` and the flagged address; the sanctions hold is covered by integration tests and the sanctions eval fixtures.

## Stablecoin reason codes

The simulator's own codes, not a standard. An invalid address is caught before broadcast: `rejected`, no case.

| Code | Meaning | Route and fix |
|---|---|---|
| `SC_UNCONFIRMED` | Transaction dropped before finality. No money moved on chain | rule: `return_to_sender` |
| `SC_WRONG_NETWORK` | The address exists only on other networks than the payment's ([stablecoin-sim](../rails/stablecoin-sim/README.md)) | agent: `check_chain_tx` (payment's network), `lookup_address` (address's networks), customer message → `resend_corrected` on a valid network, or `request_info` |
| `SC_ADDRESS_FLAGGED` | Beneficiary address is on the risk list | `compliance` |
