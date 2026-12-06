# Deploying to Kubernetes

Manifests are in [deploy/k8s/](../deploy/k8s/). No cluster runs them in production (the planned demo host is Heroku, [deploy.md](deploy.md)); CI deploys them to a throwaway kind cluster and smoke-tests on every push. Why: [decisions.md](decisions.md) §20.

## Layout

- **Image** ([Dockerfile](../Dockerfile)): one for every process, running the TypeScript sources with `tsx` beside the built UI, non-root. Default command: the web server.
- **`base/`** (Kustomize): `migrate` Job, `web` and `case-processor` Deployments, `web` Service, ConfigMap, Gateway API `Gateway` and `HTTPRoute` for HTTPS. Containers run non-root, read-only root filesystem, no privilege escalation, all capabilities dropped.
- **`overlays/kind/`**: in-cluster Postgres, Envoy Gateway, test secrets, `smoke.sh`.
- **`overlays/production/`**: managed Postgres over verified TLS, cert-manager, a registry image. CI renders it, never deploys it.

## How it starts

1. The `migrate` Job runs `db/migrate.ts`, then the seed. Both are safe to repeat (advisory lock, recorded migrations, fixed seed keys).
2. Web and case-processor pods have a `wait-for-schema` init container running `db/migrate.ts --check` until nothing is pending, so no pod runs on an old schema whatever the apply order.
3. A Job is immutable, so delete it before each release: `kubectl -n payment-ops delete job migrate --ignore-not-found`. Finished Jobs go after an hour (`ttlSecondsAfterFinished`).

## Probes

| Process | Probe | Endpoint | Meaning |
|---|---|---|---|
| web | startup, liveness | `GET /api/health` | The process answers. Never touches the database, so an outage doesn't restart the pod |
| web | readiness | `GET /api/ready` | The database answers `SELECT 1`; 503 removes the pod from traffic. The ping shares the request pool, so the probe waits 6 s (above the pool's 5 s connection wait) and needs three misses. With one replica, failing readiness means no web traffic |
| case-processor | liveness | `GET /health` on `PROCESSOR_HEALTH_PORT` (9090) | 503 once no poll has started for 120 s (`STALL_AFTER_MS`). A failing poll still counts, so a database outage doesn't restart it |

The case processor serves the endpoint only when `PROCESSOR_HEALTH_PORT` is set (not on Heroku).

## Scaling and connections

- **Case processor: 2 replicas**, safe at any count: claims use `FOR UPDATE SKIP LOCKED` and a lease, and every status change requires holding it. On `SIGTERM` it stops claiming and releases its in-flight case within 10 s; grace period 30 s.
- **Web: 1 replica, `Recreate`.** The simulated rails keep scheduled events in web memory and every web process runs payment recovery, so two web pods would act on each other's payments. A release is therefore a short outage; recovery repairs the events the old pod held. With real rails, web would scale with rolling updates and a PodDisruptionBudget.
- **Connection budget.** `DB_POOL_MAX` (default 10) is set to web 5, case processor 3, migrate and seed 2, wait-for-schema 1. Keep `web replicas × 5 + processor replicas × 3 + 3` under `max_connections`: 14 here.

## Run it locally on kind

Needs Docker, kind, kubectl, Helm, jq and openssl.

```bash
deploy/k8s/overlays/kind/smoke.sh      # creates the cluster if needed, builds, deploys, tests
kubectl -n envoy-gateway-system port-forward \
  "$(kubectl -n envoy-gateway-system get service -o name -l gateway.envoyproxy.io/owning-gateway-name=payment-ops)" 8443:443
open https://localhost:8443            # self-signed certificate: accept the warning
kind delete cluster --name payment-ops # when done
```

`smoke.sh` checks health and readiness, signs in, loads the demo batch, waits for a rules proposal, checks both processors started and rolls the case processor; on failure it prints pods, events and logs. No `ANTHROPIC_API_KEY` is set, so it never calls the model.

## Production overlay

Create before `kubectl apply -k deploy/k8s/overlays/production`:

- Namespace `payment-ops`.
- Secret `payment-ops-secrets` with `DATABASE_URL`, `SESSION_SECRET` (at least 32 characters) and, for the agent, `ANTHROPIC_API_KEY`. Never in the repository; a secrets manager (say External Secrets from AWS Secrets Manager) can create it.
- ConfigMap `database-ca` with the database CA bundle as `ca.pem` (RDS: `global-bundle.pem`). The overlay sets `PGSSLMODE=verify-full` and `NODE_EXTRA_CA_CERTS`. `DATABASE_URL` must not carry `sslmode` or `ssl`: node-postgres reads `PGSSLMODE` only when the URL sets nothing, so a copied `?sslmode=require` would replace verification.
- cert-manager with Gateway API support and a ClusterIssuer `letsencrypt` using DNS-01 (the Gateway has only an HTTPS listener, so HTTP-01 can't answer), and a Gateway API controller with GatewayClass `public`.
- The image: set `images` in the overlay (`ghcr.io/owner/payment-ops-agent` is a placeholder) to a tag built from `main`.
- The hostname: replace `payment-ops.example.com`.

The session cookie is `Secure`; the Gateway provides HTTPS.

## Limits

- Runs TypeScript through `tsx` (a `node --import` loader, one process per container), not compiled JavaScript: a few seconds slower to start, and the image carries the sources.
- A web release is a short outage (`Recreate`).
- kind has one node: no multi-node scheduling or drain is tested.
- No HorizontalPodAutoscaler: the case processor is bound by the model and `MAX_OPEN_CASES`, not CPU, and web can't scale yet.
- `GET /api/ready` is public; it reveals only whether the database answers.
