# server
The web process: an Express 5 app that serves `/api` and hands every other request to Next.js running in-process.

- `createApp(services, nextHandler)` builds the app. Order: request context (id and logger), security headers, session and page guard (from `src/auth/`), the `/api` router, the Next handler, the error handler. Dependencies are injected, so tests build it with mocks and call it with supertest.
- `serverMain.ts` starts it and shuts down gracefully: stop accepting connections, stop the wiring (ticker, rail subscriptions, events in progress), close Next, close the pool.
- `serverWiring.ts` builds the web process's object graph (ledger, payments over the simulated rails, rail event handling and recovery, gateway, services). Options can override the clock and scenarios, and it exposes the ticker and rail events so integration tests can run the whole system.
- `deliveryTicker.ts` drives the simulated rails: it delivers due events on a short interval (without it simulated payments never settle) and periodically recovers stuck payments. Ticks never overlap and a failing step is logged.
- `routes/` holds one router per resource, each taking the service class it calls (route tests build the app with `vi.fn` mocks of the services, `mockAppServices`). Bodies and queries are parsed with the schemas of `contract/api/`, responses are encoded through them, and routes throw domain errors for the error middleware.
- `services/` holds what the routes call: case queries and actions, overview, ledger and audit views, reversal requests (over the gateway's `ReversalDesk`), eval runs, and the demo batch. The read-only queries behind the case and audit views (`CaseViewRepository`: the latest proposal with its approvals, the audit log) live here because the server is their only reader; the case and audit services are unit-tested against `MockCaseViewReader`.
- `middleware/` holds the cross-cutting concerns: request context, security headers and error mapping.

Rules enforced here:
- **`/api` is the only API.** No Next route handlers (`app/**/route.ts`) and no Server Actions, so every read and write passes the same middleware.
- **Deny by default.** Only `/api/health`, `/api/ready` (503 while the database does not answer, for a readiness probe) and the session routes are public. Every other route needs a session and passes `requireReviewer` (`roleAccess.ts`).
- **Roles.** `ops` and `compliance` both pass the route guard. What `ops` may not see (compliance cases, their audit rows and ledger postings) is hidden in the services (`canSeeRoute`, `hiddenRouteFor` in `roleAccess.ts`), as a 404 or by leaving it out of lists and counts. Balances are aggregates and include compliance money.
- **Case actions** (approve, reject, human proposal, customer reply) require an `idempotencyKey` but are guarded by case and proposal status and by unique constraints, so a replay answers 409. `POST /api/payments` is truly idempotent: 201 for the first call, 200 with the same payment on a replay.
- **Open-case budget.** Payment creation and the demo batch answer 409 once `MAX_OPEN_CASES` is used up (a replay of an existing key passes). It is the cap on LLM spend, enforced by `PaymentService` under a lock (see `payments`); the demo batch asks for room for all its payments up front.
- **Reads do not write.** Viewing a case uses the gateway's `peek`; only approve and reject can escalate a case.
- **The customer reply is a simulated channel.** A signed-in reviewer types it, it is length-capped, and the audit entry names who entered it. The agent treats it as untrusted.
- **Eval runs** from the UI use scripted models only, one at a time, with a timeout.

Depends on: express, next, auth, cases, config, contract, db, errors, evals, gateway, ledger, logger, payments, rails, rules, types.
