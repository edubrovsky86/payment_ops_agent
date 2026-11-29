# case-processor
The case processor process (`npm run case-processor`, entry `caseProcessorMain.ts`): loads config, builds one pool and the services, and polls the case queue until it is told to stop.

- `caseProcessor.ts`: `CaseProcessor.processNext()` claims one case (lease `CASE_LEASE_MS`), escalates it without routing when `attempts` exceed `MAX_ATTEMPTS`, otherwise calls the injected `CaseRouter` and logs its outcome (`caseProposed`, `caseEscalated`, `caseLeaseLost`). A router that throws is logged once and the case keeps its lease: it becomes claimable again when the lease expires (`attempts` then limits the retries), it is never marked failed. One case at a time per process.
- `caseQueue.ts`: `CaseQueue` interface and `PostgresCaseQueue` (claim through `CaseRepository.claimNext`; escalation of an exhausted case is one transaction: conditional `processing` to `escalated` plus a `case_escalated` audit entry).
- `caseProcessorLoop.ts`: `runCaseProcessorLoop` polls again at once after a case and waits `CASE_POLL_INTERVAL_MS` plus up to `CASE_POLL_JITTER_MS` (`caseProcessorPolling.ts`) when the queue is empty; a failing poll is logged and retried.
- `caseProcessorShutdown.ts`: the one place for the process lifecycle. `SIGTERM`/`SIGINT` stop claiming, wait for the in-flight case (up to `SHUTDOWN_TIMEOUT_MS`), close the pool, exit; `unhandledRejection`/`uncaughtException` log once and exit.
- `escalatingCaseRouter.ts`: placeholder `CaseRouter` that escalates every case ('no router configured'). `createCaseRouter` in `caseProcessorMain.ts` returns it until the real router is wired in.

No lease renewal: `CASE_LEASE_MS` (180 s) is longer than `AGENT_TIMEOUT_MS` (60 s) plus the rest of routing, so a healthy routing finishes inside its lease. If a lease is lost anyway, the router's conditional writes return `caseLeaseLost`.

Integration tests: `tests/integration/caseProcessor/` (racing processors, crash recovery, attempts limit, throwing router, shutdown, the real process). Depends on: cases, db, config, logger, errors, types.
