# rails
The contracts of the payment rails, shared by the simulators and their consumers.

- `Rail`: `submit` (returns submitted or refused, idempotent per payment) and `subscribe` (delivers `RailEvent`s). `DeliversDue` is implemented by simulators whose events are delivered when due on the injected `Clock`.
- `RailEvent`: a union of `railAccepted`, `railSettled`, `railRejected` and `railReturned`.
- Reason codes: per-rail code sets (SEPA, stablecoin) combined in the `ReasonCode` union. Stored and transmitted codes never change.
- `Party`: a debtor or creditor.

The simulators (`sepa-sim/`, `stablecoin-sim/`) implement `Rail` and pass the shared contract in `testing/mocks/contracts/railContract.ts`. Depends on: contract, errors, types.
