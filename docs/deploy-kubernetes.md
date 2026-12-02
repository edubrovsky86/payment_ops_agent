# Deploying to Kubernetes

The app runs on Kubernetes with the manifests in [deploy/k8s/](../deploy/k8s/). No cluster runs it in production: the live demo is a single host ([deploy.md](deploy.md)), and CI proves the manifests on every push by deploying them to a throwaway kind cluster and running a smoke test. Why: [decisions.md](decisions.md) §20.

## Layout

- **Image** ([Dockerfile](../Dockerfile)): one image for every process. It runs the TypeScript sources with `tsx` (as `npm start` does) next to the built UI, as a non-root user. The default command is the web server.
- **`base/`** (Kustomize): the `migrate` Job, the `web` and `case-processor` Deployments, the `web` Service, a ConfigMap, and a Gateway API `Gateway` and `HTTPRoute` for HTTPS. Every container runs non-root with a read-only root filesystem, no privilege escalation and all capabilities dropped.
- **`overlays/kind/`**: Postgres inside the cluster, Envoy Gateway, test secrets, and `smoke.sh`, which deploys and checks everything.
- **`overlays/production/`**: a managed Postgres (for example RDS) over verified TLS, cert-manager for the certificate, and an image from a registry. CI renders it but never deploys it.

## How it starts

There is no release phase as on Heroku, so the order comes from the cluster:

1. The `migrate` Job runs `db/migrate.ts` and then the seed. Both are safe to repeat: migrations take an advisory lock and are recorded, and the seed uses fixed keys.
2. The web and case-processor pods start with a `wait-for-schema` init container that runs `db/migrate.ts --check` until no migration is pending. A pod never runs against an old schema, whatever order things are applied in.
3. A Job is immutable, so a release deletes the old one before applying: `kubectl -n payment-ops delete job migrate --ignore-not-found`. Finished Jobs are removed after an hour (`ttlSecondsAfterFinished`).

## Probes

| Process | Probe | Endpoint | Meaning |
|---|---|---|---|
| web | startup, liveness | `GET /api/health` | The process answers. It never touches the database, so an outage doesn't restart the pod |
| web | readiness | `GET /api/ready` | The database answers `SELECT 1`; 503 takes the pod out of traffic until it does. The ping shares the request pool, so the probe waits 6 s (above the pool's 5 s connection wait) and needs three misses. With one replica, failing readiness means no web traffic at all |
| case-processor | liveness | `GET /health` on `PROCESSOR_HEALTH_PORT` (9090) | 503 once the loop hasn't started a poll for 120 s (`STALL_AFTER_MS`). A failing poll still counts, so a database outage doesn't restart it |

The case processor serves its endpoint only when `PROCESSOR_HEALTH_PORT` is set. On Heroku it isn't.

## Scaling and connections

- **Case processor: 2 replicas.** Safe at any count: cases are claimed with `FOR UPDATE SKIP LOCKED` and a lease, and every status change is conditional on holding it. On `SIGTERM` a pod stops claiming and releases its case in flight within 10 s; the grace period is 30 s.
- **Web: 1 replica, replaced with `Recreate`.** The simulated rails keep scheduled events in the web process's memory, and every web process runs payment recovery, so two web pods would act on each other's payments. A rolling update would run two at once, so a release stops the old pod before starting the new one: a short outage, and the events the old pod still held are repaired by recovery as after any restart. With real, external rails the web process would scale with rolling updates and a PodDisruptionBudget.
- **Connection budget.** Each process opens up to `DB_POOL_MAX` connections (default 10). The manifests set web 5, case processor 3, migrate and seed 2, and wait-for-schema 1. Keep `web replicas × 5 + processor replicas × 3 + 3` under the database's `max_connections`: 14 with the defaults here.

## Run it locally on kind

Needs Docker, kind, kubectl, Helm, jq and openssl.

```bash
deploy/k8s/overlays/kind/smoke.sh      # creates the cluster if needed, builds, deploys, tests
kubectl -n envoy-gateway-system port-forward \
  "$(kubectl -n envoy-gateway-system get service -o name -l gateway.envoyproxy.io/owning-gateway-name=payment-ops)" 8443:443
open https://localhost:8443            # self-signed certificate: accept the warning
kind delete cluster --name payment-ops # when done
```

`smoke.sh` checks health and readiness, signs in, loads the demo batch, waits for a case with a rules proposal, checks both case processors started, and restarts the case processor with a rolling update. On failure it prints the pods, events and logs. The kind overlay sets no `ANTHROPIC_API_KEY`, so agent cases are escalated and the smoke test never calls the model.

## Production overlay

What it assumes, and what you create before `kubectl apply -k deploy/k8s/overlays/production`:

- The namespace `payment-ops`.
- The Secret `payment-ops-secrets` with `DATABASE_URL`, `SESSION_SECRET` (at least 32 characters) and, to turn the agent on, `ANTHROPIC_API_KEY`. Real secrets are never in the repository; a secrets manager (for example External Secrets from AWS Secrets Manager) can create it.
- The ConfigMap `database-ca` with the database's CA bundle as `ca.pem` (RDS: `global-bundle.pem`). The overlay sets `PGSSLMODE=verify-full` and `NODE_EXTRA_CA_CERTS`, so the connection is encrypted and the server certificate is checked, unlike `no-verify` on Heroku. `DATABASE_URL` must not carry `sslmode` or `ssl`: node-postgres reads `PGSSLMODE` only when the URL sets nothing, so `?sslmode=require` copied from a console would replace verification.
- cert-manager with its Gateway API support enabled and a ClusterIssuer named `letsencrypt` that uses a DNS-01 solver (the Gateway has only the HTTPS listener, so HTTP-01 has no port 80 to answer on), and a Gateway API controller whose GatewayClass is named `public`.
- The image in a registry: set `images` in the overlay (`ghcr.io/owner/payment-ops-agent` is a placeholder) to a tag built from `main`.
- The hostname: replace `payment-ops.example.com`.

The session cookie is `Secure`, so the app must be reached over HTTPS, which the Gateway provides.

## Limits

- The image runs TypeScript through `tsx` (as a `node --import` loader, so each container is one process) instead of compiled JavaScript, as on Heroku. Startup is a few seconds slower and the image carries the sources.
- A web release is a short outage (`Recreate`, see Scaling).
- The kind cluster has one node, so the smoke test doesn't exercise scheduling across nodes or a node drain.
- No HorizontalPodAutoscaler: the case processor is bounded by the model and `MAX_OPEN_CASES`, not CPU, and the web process can't scale yet (see Scaling).
- `GET /api/ready` is public, like `/api/health`. It tells a caller only whether the database answers.
