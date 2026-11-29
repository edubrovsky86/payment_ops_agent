# rails/sepa-sim
Deterministic SEPA simulator that implements `Rail`. A scenario file says what happens to each payment, and the injected `Clock` says when. The simulator starts no timers.

- `SepaSimRail({ clock, scenario })`: `submit`, `subscribe`, and `deliverDue()`, which delivers every event whose time has come. The caller runs `deliverDue` (a ticker/poller at runtime, or a test after moving the clock). `SepaSimRail` implements `DeliversDue` so wiring can treat all simulators alike. Every due event is attempted. An event whose listener throws stays queued and is retried on the next call, and `deliverDue` rejects with an `AggregateError` after the loop, so one failing event never blocks later ones. Delivery is at-least-once: a retry can reach listeners that already got the event, so listeners must be idempotent.
- Events: `railAccepted` at submit time, then `railSettled` or `railRejected` after `delayMs`, and for `settleThenReturn` a `railReturned` after `returnDelayMs`. Event ids are `<paymentId>:<kind>`, so the same payment gives the same ids on a fresh rail. Submitting a `paymentId` again emits nothing new.
- Scenario (`sepaScenario.ts`, with the outcome types and default delays; the rail is in `sepaSimRail.ts`, Zod-validated): `{ name, default, rules }`. The first rule whose `match` (`paymentId`, `creditorAccount`, `debtorAccount`; all given fields must match) decides. Outcomes: `settle`, `reject` (one of the 9 SEPA reason codes), `refuse` (`cutoff_missed` or `invalid_address`, returned by `submit` as `railRefused`), `settleThenReturn`.
- `parseScenario(data)`, `loadScenarioFile(path)`, `outcomeFor(scenario, instruction)`.
- Scenario files live in `scenarios/sepa/`: `demo.json` (every reason code, a cut-off refusal and a return, keyed by creditor account) and `all-settle.json`.

Depends on: `rails/rail`, `rails/railEvent`, `rails/reasonCodes`, `types`, `errors`. Passes `describeRailContract` from `testing/mocks/contracts`.
