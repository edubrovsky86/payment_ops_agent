# case-processor

The process (`npm run case-processor`) that claims cases one at a time and routes them to rules, the agent or escalation. It needs the web process's configuration, `SESSION_SECRET` included.

- **Polling:** every `CASE_POLL_INTERVAL_MS` (2,000) plus up to 500 ms of jitter: fast enough for the demo, light on the database, and processors don't poll in step.
- **Retries are bounded by `attempts`.** Past `MAX_ATTEMPTS` (3: two crashes on the same case means something is wrong with the case, not the process) a case is escalated without routing. A router that throws is logged and the case released unchanged. A conflict that persists on an agent-route case reruns the agent (a paid call) on every claim until then.
- **Compliance never reaches rules, the agent or the gateway.** It is escalated directly.
- **No lease renewal.** `CASE_LEASE_MS` (180,000) is longer than the agent timeout plus the rest of routing, so a healthy processor never loses its lease; a lost lease ends routing without a write.
- **Without `ANTHROPIC_API_KEY`** rules still work and agent cases are escalated.
- **Health:** with `PROCESSOR_HEALTH_PORT` set, `GET /health` answers 503 once no poll has started for 120 s. A failing poll still counts, so a database outage doesn't look like a stuck loop.
- **Shutdown:** stop claiming, wait for the case in flight and release it, close the pool.

## Running several instances

Supported, and tested by racing two processors over one queue.

- The claim commits before the model call, so no transaction stays open during it.
- Every status change is conditional (`WHERE status = $from AND locked_by = $me`); a processor that changes no rows has lost the case.
- A slow processor finishing a case another took over is stopped by unique constraints and ledger idempotency keys.
- Instances share only Postgres. Each opens up to `DB_POOL_MAX` (default 10) connections, so the database's connection limit caps the count.
- Polling with jitter is enough; `LISTEN/NOTIFY` would be an optimization.
