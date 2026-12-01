# rails
The contracts of the payment rails, shared by the simulators and their consumers.

- `Rail`: `submit` (returns submitted or refused, idempotent per payment) and `subscribe` (delivers `RailEvent`s). `DeliversDue` is implemented by simulators whose events are delivered when due on the injected `Clock`.
- `RailEvent`: a union of `railAccepted`, `railSettled`, `railRejected` and `railReturned`.
- Reason codes (per-rail sets combined in the `ReasonCode` union) and `Party` live in `contract/rails/`. Stored and transmitted codes never change.

The simulators (`sepa-sim/`, `stablecoin-sim/`) implement `Rail` and pass the shared contract in `testing/mocks/contracts/railContract.ts`. Depends on: contract, errors, types.
