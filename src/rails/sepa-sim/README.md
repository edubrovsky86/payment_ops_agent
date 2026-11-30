# rails/sepa-sim
Deterministic SEPA simulator implementing `Rail` and `DeliversDue`. A Zod-validated scenario file says what happens to each payment (first matching rule wins, else the default), and the injected `Clock` says when. The simulator starts no timers: the caller runs `deliverDue()` (a ticker at runtime, a test after moving the clock).

- Outcomes: settle, reject with a SEPA reason code, refuse at submit (`railRefused`), or settle and later return.
- Event ids are `<paymentId>:<kind>`, so a payment gives the same ids on a fresh rail, and submitting a payment again emits nothing new.
- Delivery is at-least-once: an event whose listener throws stays queued and is retried, so listeners must be idempotent. One failing event never blocks later ones.
- Scenario files live in `scenarios/sepa/`.

Depends on: contract, errors, types.
