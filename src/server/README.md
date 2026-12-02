# server

The web process: Express 5 serves `/api` and hands every other request to Next.js in-process. A ticker drives the simulated rails (without it payments never settle) and recovers stuck payments; ticks never overlap.

- **`/api` is the only API.** No Next route handlers or Server Actions, so every read and write passes the same middleware.
- **Deny by default.** Only `/api/health`, `/api/ready` (503 while the database doesn't answer) and the session routes are public; every other route needs a reviewer session.
- **Roles.** `ops` and `compliance` both pass the route guard. The services hide what `ops` may not see (compliance cases, their audit rows and ledger postings), as a 404 or by leaving it out of lists and counts. Balances are aggregates and include compliance money.
- **Idempotency.** Case actions require an `idempotencyKey` but are guarded by status and unique constraints, so a replay answers 409. `POST /api/payments` is truly idempotent: 201, then 200 with the same payment.
- **Open-case budget.** Payment creation and the demo batch answer 409 once `MAX_OPEN_CASES` is used up; the batch needs room for all its payments up front.
- **Reads don't write.** Viewing a case uses the gateway's `peek`; only approve and reject can escalate.
- **The customer reply is a simulated channel.** A signed-in reviewer types it, it is length-capped, the audit entry names who entered it, and the agent treats it as untrusted.
- **Eval runs** from the UI use scripted models only, one at a time, with a timeout.
