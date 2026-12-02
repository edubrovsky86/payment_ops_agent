# Kubernetes plan

Started 2026-12-01. Goal: the app runs on Kubernetes, proven on every push by deploying it to a kind cluster in CI, while the live demo stays on a cheap single host (Heroku or one EC2 box). No cluster runs in production, so the manifests cost nothing.

Sequential, not orchestrated: the work is small, everything depends on the image, and the fixes cross module boundaries.

## What already fits

- The case processor claims cases with `FOR UPDATE SKIP LOCKED` and leases, so it runs as several replicas.
- Both processes handle `SIGTERM` (the processor releases its case in flight within 10 s).
- Migrations take an advisory lock and the seed is idempotent, so they can run as a Job.
- The web process is stateless (signed cookie session).

## Gaps and their fixes

| # | Gap | Fix |
|---|---|---|
| 1 | No release phase: pods can start before migrations ran | A migration Job, plus `db:migrate --check` (exits non-zero if a migration is pending, applies nothing) as an init container in the web and processor pods |
| 2 | Each process opens up to 10 connections (`POOL_MAX`, fixed), which limits replicas | `DB_POOL_MAX` in `src/config/env.ts` (default 10), passed to `createPool` as an option; manifests use 5 for web and 3 for the processor |
| 3 | `/api/health` doesn't touch the database, so a pod is ready while Postgres is down | `GET /api/ready` runs `SELECT 1` with a short timeout (503 on failure); readiness uses it, liveness stays on `/api/health` so an outage doesn't restart every pod |
| 4 | The case processor has no probe, so a hung loop is never restarted | The loop records its last completed poll through the `Clock`; an optional health endpoint (`PROCESSOR_HEALTH_PORT`, off by default) returns 503 when that is older than 120 s (above the 60 s agent timeout). The staleness check is pure and unit-tested |
| 5 | The session cookie is `Secure` in production, so sign-in needs HTTPS | No flag to turn it off. The kind overlay serves HTTPS with a cert-manager self-signed certificate, so the smoke test can sign in |

## Steps

1. **Code fixes 1–4**, with unit tests for the pure parts, integration tests for `--check` and `/api/ready`, and module READMEs updated.
2. **Image.** Multi-stage `Dockerfile` and `.dockerignore`: build stage runs `npm ci` and `next build`; runtime stage has production dependencies and `.next/`, Node 24, non-root. One image for web, processor and migrations.
3. **Manifests** in `deploy/k8s/`, with Kustomize:
   - `base/`: web Deployment (2 replicas, probes, resources, PodDisruptionBudget, Service), processor Deployment (2 replicas, liveness on the heartbeat), migration Job (`db:migrate && db:seed`), ConfigMap, Secret, Ingress. Non-root, read-only root filesystem (an `emptyDir` where Next writes), no privilege escalation, 30 s termination grace period.
   - `overlays/kind/`: Postgres as a one-replica StatefulSet, self-signed TLS.
   - `overlays/production/`: external Postgres (for example RDS) with `PGSSLMODE`, cert-manager TLS. Written, not deployed.
4. **CI job `k8s`**: build the image, create a kind cluster, load the image, apply the kind overlay, wait for Postgres, the Job and both rollouts, then smoke test over HTTPS: `/api/health` and `/api/ready`, sign in, load the demo batch, wait for a case with a rules proposal, and `kubectl rollout restart` the processor cleanly. On failure, dump pod logs and events.
5. **Docs**: `docs/deploy-kubernetes.md` (local kind run, production overlay assumptions, connection budget: replicas × pool size + Job under `max_connections`), an entry in `docs/decisions.md` (tested in CI, not deployed), `DB_POOL_MAX` in `docs/deploy.md`.
6. **Gates and review**: every gate, the new CI job green, an independent `review-invariants` review, then commit.

## Changes while building

- **Gateway API with Envoy Gateway instead of an Ingress:** ingress-nginx is retired.
- **Kind's certificate from `openssl` instead of cert-manager:** fewer moving parts in CI. The production overlay still uses cert-manager.
- **Web stays at 1 replica:** the simulated rails keep scheduled events in the web process's memory, and every web process runs recovery. The case processor runs 2.
- **The production overlay verifies the database's TLS certificate** (`PGSSLMODE=verify-full` with a mounted CA bundle), unlike `no-verify` on Heroku.
- **`DB_POOL_MAX` and `PROCESSOR_HEALTH_PORT` added to `env.ts` now** rather than after T2.2: a rebase conflict there is two lines.

## Clash with the review follow-up build

T2.2 owns `src/config/env.ts`. Fix 2 waits until T2.2 merges; the image, manifests, `--check` and `/api/ready` go first.

## Done when

- The `k8s` CI job passes, including sign-in and a processed case.
- Scaling the processor to 2 replicas processes each case once (the existing race tests already cover the claim).
- Heroku behaviour is unchanged with no new variables set.

Then move this folder to `docs/archive/<start date>-kubernetes/`.
