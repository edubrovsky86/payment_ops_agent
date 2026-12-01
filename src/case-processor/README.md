# case-processor
The case processor process (`npm run case-processor`, entry `caseProcessorMain.ts`): loads config, builds one pool and the services, and polls the case queue until it is told to stop. It needs the same configuration as the web process (`loadEnv`), including `SESSION_SECRET`.

Concepts:
- **Processing loop.** `CaseProcessor.processNext()` claims one case (with a lease), escalates it without routing when `attempts` exceed `MAX_ATTEMPTS`, otherwise calls the injected `CaseRouter`. One case at a time per process. A router that throws is logged once and the case is released (lease ends, status and `attempts` stay), so `attempts` limits the retries and the case is never marked failed. The loop polls again at once after a case and waits with jitter when the queue is empty.
- **Queue.** `CaseQueue` (claim, release, escalate with its audit entry) is declared in `caseProcessor.ts`; `PostgresCaseQueue` implements it in short transactions. The processor and the router are unit-tested against a mock queue; the SQL is covered by the integration tests only.
- **Routing.** `CaseRoutingService` is the real `CaseRouter`. It runs `evaluateRules`. A compliance route or a screening match is escalated directly: rules, the agent and the gateway never see it. A rule proposal or an agent proposal goes to the gateway's `submit` with `lockedBy` from the claimed case. Outcomes are `caseProposed`, `caseEscalated` and `caseLeaseLost` (a `ConflictError` from the gateway). Without an agent (`CaseAgent`) configured, agent cases are escalated.
- **Wiring.** `caseProcessorWiring.ts` builds the real router: ledger, gateway, and the case agent over the Anthropic client with the call log wrapped so a failing write does not stop a run. Without `ANTHROPIC_API_KEY` rules still work. The chain simulator lives in the web process, so the agent reads the chain from the payment tables (`ChainTransferRepository`).
- **Lifecycle.** `caseProcessorShutdown.ts` is the one place for it: on `SIGTERM`/`SIGINT` stop claiming, wait for the in-flight case (then release it), close the pool, exit; unhandled errors log once and exit.

There is no lease renewal: `CASE_LEASE_MS` is longer than the agent timeout plus the rest of routing, so a healthy routing finishes inside its lease. If a lease is lost anyway, the router's conditional writes return `caseLeaseLost`.

## Running many instances

- **Failure handler is short and idempotent.** It records the rail event (unique on the rail event id, so a replay does nothing), posts the suspense entries with an idempotency key derived from the payment, creates the case (unique on `payment_id`) and returns. It never calls the agent.
- **Claim with a lease, in a short transaction.** A case processor runs `SELECT … WHERE status = 'new' (or an expired lease) FOR UPDATE SKIP LOCKED LIMIT 1`, sets `status = 'processing'`, `locked_by` and `lock_expires_at`, and commits. It does not hold a database transaction open during the LLM call.
- **Crashed case processors recover.** A `processing` case whose lease has expired is claimable again. `attempts` is incremented on each claim, and after `MAX_ATTEMPTS` the case becomes `escalated`.
- **Every status change is conditional.** `UPDATE … WHERE id = $1 AND status = $2 AND locked_by = $3`. If it changes no rows, the case processor lost the case and stops without writing.
- **Work can safely happen twice.** If a lease expires while a slow case processor is still running, two case processors may finish the same case. Writes are protected by unique constraints (one open proposal per case, one approval per reviewer per case) and by ledger idempotency keys derived from the case or proposal id.
- **No state in process memory.** Instances share nothing except Postgres. No in-memory queues, caches of case state or module-level singletons.
- **Case processors run as their own process** (`src/case-processor/`, started by `npm run case-processor`), so they scale and fail separately from the web app. Each process has its own connection pool, with a size set so the total across instances stays under the database limit. Case processors shut down gracefully on `SIGTERM`: stop claiming, finish or release the current case, close the pool.
- **Polling is enough.** Case processors poll on an interval with a small random jitter. `LISTEN/NOTIFY` can be added later as an optimization, not a requirement.

Integration tests: `tests/integration/caseProcessor/`. Depends on: agent, cases, config, contract, db, errors, gateway, ledger, logger, payments, rules.
