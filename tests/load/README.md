# Load test

A k6 script, `read-only-journey.js`, for the read path of the review UI. Install k6 first (`brew install k6`, or see https://grafana.com/docs/k6/latest/set-up/install-k6/).

## Run it

1. Start the stack as in the root README (`npm run dev` or `npm run build && npm start`, plus `npm run case-processor`) on a throwaway database.
2. Sign in and click **Load demo batch** once, so the queue has cases to read. The script stops in `setup()` with a message if there are none.
3. Run it:

```bash
BASE_URL=http://localhost:3000 npm run load
# more load or a longer run
BASE_URL=http://localhost:3000 VUS=100 DURATION=60s npm run load
```

Defaults: `BASE_URL=http://localhost:3000`, `VUS=20`, `DURATION=30s`.

## What it does

Each virtual user logs in once through the mock login (`POST /api/session`, role `compliance`, so every case is visible) and then loops: `GET /api/overview`, `GET /api/cases`, `GET /api/cases/:id` for a random case from the queue, and waits 0.5 s.

`POST /api/demo/batch` is not in the script: it creates payments and is guarded by `MAX_OPEN_CASES`. Approvals and rejections are not in it either, so the run changes no data.

Thresholds (the run fails if either is crossed): `http_req_duration` p95 under 500 ms, and an error rate under 1% (`http_req_failed` and the script's own check failures).

The session cookie is `Secure` when `NODE_ENV=production` (which `npm start` sets), and k6 does not keep a `Secure` cookie received over plain http. The script copies the cookie into each virtual user's jar itself and sets `noCookiesReset`, so it works against `npm start` on localhost and against an https deployment.

## Results

Run on a laptop (Apple silicon), server (`npm start`, one process), case processor and Postgres 18 on the same machine, 30 payments loaded by the demo batch, no API key:

| Run | Requests | Requests per second | p95 | Errors |
|---|---|---|---|---|
| 20 VUs, 30 s | 3,502 | 117 | 12.2 ms | 0% |
| 100 VUs, 30 s | 17,802 | 585 | 14.1 ms | 0% |

## What it proves and what it does not

It shows that the read endpoints (a few queries per request, no model call) answer in milliseconds at this data size, and that the pool and the Express process hold up with 100 concurrent readers on one machine.

It does not prove anything about: writes or the hot-account case (many postings to one ledger account, which the integration tests cover for correctness under parallel postings, not for throughput); the case processor or the agent; a real network and TLS; a larger data set (30 payments and about 25 cases, not millions of ledger rows); or Heroku dyno and database limits. The 100-user run mostly measures the load generator and the laptop. Treat the numbers as a smoke test of the read path.
