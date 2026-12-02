# rails/sepa-sim

Deterministic SEPA simulator. A scenario file says what happens to each payment (first matching rule wins, else the default): settle, reject with a SEPA reason code, refuse at submit, or settle and later return.

- **No timers.** The injected `Clock` says when; the caller runs `deliverDue()` (a ticker at runtime, a test after moving the clock).
- **Stable event ids** (`<paymentId>:<kind>`), so a fresh rail gives the same ids and resubmitting emits nothing new.
- **At-least-once delivery.** An event whose listener throws stays queued and is retried, so listeners must be idempotent. One failing event never blocks later ones.
