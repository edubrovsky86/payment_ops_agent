# case-processor

The case processor process (`npm run case-processor`, entry `caseProcessorMain.ts`): builds one pool and the services, then polls the case queue until told to stop. It needs the web process's configuration (`loadEnv`), `SESSION_SECRET` included.

## Concepts

- **Loop:** `CaseProcessor.processNext()` claims one case with a lease, escalates it without routing once `attempts` exceeds `MAX_ATTEMPTS`, otherwise calls the injected `CaseRouter`. One case at a time per process. A router that throws is logged once and the case released (status and `attempts` stay), so `attempts` bounds the retries. After a case it polls again at once; on an empty queue it waits with jitter.
- **Queue:** `CaseQueue` (claim, release, escalate with its audit entry) is declared in `caseProcessor.ts` and implemented by `PostgresCaseQueue` in short transactions. Processor and router are unit-tested against a mock queue; the SQL only by integration tests.
- **Routing:** `CaseRoutingService` runs `evaluateRules`. A compliance route or screening match is escalated directly, so rules, the agent and the gateway never see it. Rule and agent proposals go to the gateway's `submit` with the claim's `lockedBy`. Outcomes: `caseProposed`, `caseEscalated`, `caseLeaseLost` (a `LeaseLostError` from the gateway). Any other conflict is unexpected and propagates, so the case processor logs it and releases the case. A conflict that persists on an agent-route case reruns the agent (a paid model call) on every claim, up to `MAX_ATTEMPTS` times, before the case is escalated. Without an agent configured, agent cases are escalated.
- **Wiring:** `caseProcessorWiring.ts` builds the router: ledger, gateway, and the case agent over the Anthropic client, with the call log wrapped so a failing log write doesn't stop a run. Without `ANTHROPIC_API_KEY` rules still work. The chain simulator lives in the web process, so the agent reads transfers from the payment tables and looks addresses up in the address registry of the same stablecoin scenario file the simulator runs (`ChainTransferRepository`).
- **Health:** `processorHealth.ts`. A `Heartbeat` wrapped around the processor records when each poll starts (through the `Clock`). With `PROCESSOR_HEALTH_PORT` set, `GET /health` answers 503 once no poll has started for `STALL_AFTER_MS` (120 s), for a Kubernetes liveness probe. A failing poll still counts, so a database outage does not look like a stuck loop.
- **Shutdown:** `caseProcessorShutdown.ts`. On `SIGTERM`/`SIGINT`: stop claiming, wait for the case in flight (then release it), close the pool, exit. Unhandled errors log once and exit.

No lease renewal: `CASE_LEASE_MS` is longer than the agent timeout plus the rest of routing. If a lease is lost anyway, the conditional writes return `caseLeaseLost`.

## Running several instances

Supported; `tests/integration/caseProcessor/` races two processors over one queue.

- No transaction stays open during the model call: the claim commits first.
- Every status change is conditional (`WHERE status = $from AND locked_by = $me`); a processor that changes no rows has lost the case and stops.
- If a slow processor finishes a case another one took over, unique constraints (one open proposal per case, one approval per reviewer) and ledger idempotency keys keep the second write from doing harm.
- No state in process memory: instances share only Postgres.
- Each process opens its own pool of up to `DB_POOL_MAX` (default 10), so the database's connection limit caps the instance count (see `docs/deploy.md` and `docs/deploy-kubernetes.md`).
- Polling with jitter is enough; `LISTEN/NOTIFY` would be an optimization.

Depends on: agent, cases, config, contract, db, errors, gateway, ledger, logger, payments, rules.
