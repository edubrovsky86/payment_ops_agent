# case-processor
The case processor process (`npm run case-processor`, entry `caseProcessorMain.ts`): loads config, builds one pool and the services, and polls the case queue until it is told to stop. It needs the same configuration as the web process (`loadEnv`), including `SESSION_SECRET`.

Concepts:
- **Processing loop.** `CaseProcessor.processNext()` claims one case (with a lease), escalates it without routing when `attempts` exceed `MAX_ATTEMPTS`, otherwise calls the injected `CaseRouter`. One case at a time per process. A router that throws is logged once and the case is released (lease ends, status and `attempts` stay), so `attempts` limits the retries and the case is never marked failed. The loop polls again at once after a case and waits with jitter when the queue is empty.
- **Routing.** `CaseRoutingService` is the real `CaseRouter`. It runs `evaluateRules`. A compliance route or a screening match is escalated directly: rules, the agent and the gateway never see it. A rule proposal or an agent proposal goes to the `ProposalSubmitter` with `lockedBy` from the claimed case. Outcomes are `caseProposed`, `caseEscalated` and `caseLeaseLost` (a `ConflictError` from the gateway). Without an agent configured, agent cases are escalated.
- **Wiring.** `caseProcessorWiring.ts` builds the real router: ledger, gateway, and the case agent over the Anthropic client with the call log wrapped so a failing write does not stop a run. Without `ANTHROPIC_API_KEY` rules still work. The chain simulator lives in the web process, so the agent reads the chain from the payment tables (`DbChainReader`).
- **Lifecycle.** `caseProcessorShutdown.ts` is the one place for it: on `SIGTERM`/`SIGINT` stop claiming, wait for the in-flight case (then release it), close the pool, exit; unhandled errors log once and exit.

There is no lease renewal: `CASE_LEASE_MS` is longer than the agent timeout plus the rest of routing, so a healthy routing finishes inside its lease. If a lease is lost anyway, the router's conditional writes return `caseLeaseLost`.

Integration tests: `tests/integration/caseProcessor/`. Depends on: agent, cases, config, contract, db, errors, gateway, ledger, logger, payments, rules.
