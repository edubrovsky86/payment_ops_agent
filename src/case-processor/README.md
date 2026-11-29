# case-processor
The case processor process (`npm run case-processor`, entry `caseProcessorMain.ts`): loads config, builds one pool and the services, and polls the case queue until it is told to stop.

- `caseProcessor.ts`: `CaseProcessor.processNext()` (the `CaseWork` interface of the loop) claims one case (lease `CASE_LEASE_MS`), escalates it without routing when `attempts` exceed `MAX_ATTEMPTS`, otherwise calls the injected `CaseRouter` and logs its outcome (`caseProposed`, `caseEscalated`, `caseLeaseLost`). A router that throws is logged once and the case is released (`CaseRepository.releaseCase`: the lease ends now, status and `attempts` stay), so the next claim takes it at once; `attempts` then limits the retries, and the case is never marked failed. On a shutdown timeout the in-flight case is released too. One case at a time per process.
- `caseQueue.ts`: `CaseQueue` (extends `CaseEscalator`) and `PostgresCaseQueue`: claim through `CaseRepository.claimNext`, `release` through `releaseCase`, and `escalate(claimed, reason)`, one transaction (conditional `processing` to `escalated` plus a `case_escalated` audit entry) shared by the attempts limit and the placeholder router; `false` means the lease was lost.
- `caseProcessorLoop.ts`: `runCaseProcessorLoop` polls again at once after a case and waits `CASE_POLL_INTERVAL_MS` plus up to `CASE_POLL_JITTER_MS` (`caseProcessorPolling.ts`) when the queue is empty; a failing poll is logged and retried.
- `caseProcessorShutdown.ts`: the one place for the process lifecycle. `SIGTERM`/`SIGINT` stop claiming, wait for the in-flight case (up to `SHUTDOWN_TIMEOUT_MS`, then release it), close the pool, exit; `unhandledRejection`/`uncaughtException` log once and exit.
- `caseProcessorWiring.ts`: `createCaseRouter` builds the real router: ledger, `GatewayService` (with `ResendPaymentRepository`), and `CaseAgent` over `AnthropicLlmClient` (`ANTHROPIC_API_KEY`, `LLM_AGENT_MODEL`) with the call log wrapped in `FailSafeLlmCallLog`. Without an API key it logs a warning and the router escalates agent cases ('agent not configured'); rules still work. The simulated chain lives in the web process, so the agent's `check_chain_tx` finds no transfer here.
- `escalatingCaseRouter.ts`: placeholder `CaseRouter` that really escalates every case (status plus audit entry, reason 'no router configured'). Kept for tests; the process no longer uses it.

`loadEnv` validates the whole web configuration, so the process also needs `SESSION_SECRET` set.

No lease renewal: `CASE_LEASE_MS` (180 s) is longer than `AGENT_TIMEOUT_MS` (60 s) plus the rest of routing, so a healthy routing finishes inside its lease. If a lease is lost anyway, the router's conditional writes return `caseLeaseLost`.

Integration tests: `tests/integration/caseProcessor/` (racing processors, crash recovery, attempts limit, throwing router, shutdown, the real process). Depends on: cases, db, config, logger, errors, types.
