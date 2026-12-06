# rails

The `Rail` contract the simulators implement: `submit` is idempotent per payment and returns submitted or refused; `subscribe` delivers `RailEvent`s. Simulators pass one shared contract suite. Reason codes live in `contract/rails/`; stored and transmitted codes never change.

## Finality: SEPA Instant versus stablecoin

| | SEPA Instant (SCT Inst) | Stablecoin |
|---|---|---|
| Time limit | Scheme maximum 10 seconds; banks may agree shorter | None; waits for `STABLECOIN_CONFIRMATIONS` (3: simulated, small so the demo shows the wait without being slow) |
| Limit missed | Timed out and rejected (`AB05`); payer not debited | Dropped before finality, never settles (`SC_UNCONFIRMED`); nothing moved on chain |
| Availability | 24/7, no business-day cut-off | 24/7 |
| Cut-off | Standard SCT has a daily cut-off; here the only one is the Instant deadline. A payment that can't start in time is `rejected` before the rail, no case | None |
| Undo after finality | No automatic undo. A recall (`camt.056`) asks the beneficiary bank; if it agrees, the money comes back as a `pacs.004` return (`returned`), else it stays settled | None; a mistaken payment is fixed only by a new payment, if the receiver cooperates |
| Failure after settlement | Possible: `returned` | Not possible |

SEPA risk sits after settlement, so cases come from rejections and returns. Stablecoin risk sits before finality and in the address and network choice: a bad address is rejected before broadcast, and a wrong network becomes an agent case. The SEPA simulator models the deadline as a scenario outcome, not a timer.
