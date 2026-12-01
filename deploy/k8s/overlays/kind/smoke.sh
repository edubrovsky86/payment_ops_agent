#!/usr/bin/env bash
# Deploys the app to a kind cluster and checks it end to end over HTTPS: health, readiness, sign-in, a demo batch
# processed into a case with a rules proposal, and a clean rolling restart of the case processor.
# Used by the `k8s` CI job; runs locally too. Needs docker, kind, kubectl, helm, jq, openssl and curl.
set -euo pipefail

CLUSTER=payment-ops
NAMESPACE=payment-ops
IMAGE=payment-ops-agent:kind
ENVOY_GATEWAY_VERSION=v1.10.0
LOCAL_PORT=8443
BASE_URL="https://localhost:${LOCAL_PORT}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${HERE}/../../../.." && pwd)"
WORK="$(mktemp -d)"
trap 'kill "${PORT_FORWARD_PID:-0}" 2>/dev/null || true; rm -rf "${WORK}"' EXIT

step() { printf '\n== %s\n' "$*"; }

dump() {
  step "Failure: cluster state"
  kubectl -n "${NAMESPACE}" get all,gateway,httproute || true
  kubectl -n "${NAMESPACE}" get events --sort-by=.lastTimestamp | tail -40 || true
  for pod in $(kubectl -n "${NAMESPACE}" get pods -o name); do
    echo "--- ${pod}"
    kubectl -n "${NAMESPACE}" logs "${pod}" --all-containers --tail=80 || true
  done
}
trap 'dump' ERR

# -k: the certificate is self-signed. The cookie jar keeps the Secure session cookie, which needs HTTPS.
api() { curl -ksf -b "${WORK}/cookies" -c "${WORK}/cookies" -H 'content-type: application/json' "$@"; }

rules_case_waiting() {
  api "${BASE_URL}/api/cases" \
    | jq -e '[.cases[] | select(.route == "rules" and .status == "needs_review")] | length > 0' >/dev/null
}

step "Cluster"
kind get clusters | grep -qx "${CLUSTER}" || kind create cluster --name "${CLUSTER}" --wait 120s

step "Image"
docker build -t "${IMAGE}" "${ROOT}"
kind load docker-image "${IMAGE}" --name "${CLUSTER}"

step "Envoy Gateway ${ENVOY_GATEWAY_VERSION}"
helm upgrade --install eg oci://docker.io/envoyproxy/gateway-helm --version "${ENVOY_GATEWAY_VERSION}" \
  -n envoy-gateway-system --create-namespace --wait --timeout 5m

step "Self-signed certificate"
kubectl apply -f "${HERE}/namespace.yaml"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' \
  -keyout "${WORK}/tls.key" -out "${WORK}/tls.crt" 2>/dev/null
kubectl -n "${NAMESPACE}" create secret tls payment-ops-tls --cert="${WORK}/tls.crt" --key="${WORK}/tls.key" \
  --dry-run=client -o yaml | kubectl apply -f -

step "Deploy"
# A Job is immutable: delete the previous one so the apply runs migrations again.
kubectl -n "${NAMESPACE}" delete job migrate --ignore-not-found
kubectl apply -k "${HERE}"
kubectl -n "${NAMESPACE}" rollout status statefulset/postgres --timeout=600s
kubectl -n "${NAMESPACE}" wait --for=condition=complete job/migrate --timeout=900s
kubectl -n "${NAMESPACE}" rollout status deployment/web --timeout=300s
kubectl -n "${NAMESPACE}" rollout status deployment/case-processor --timeout=300s
kubectl -n "${NAMESPACE}" wait --for=condition=Programmed gateway/payment-ops --timeout=180s

step "Port-forward the gateway"
ENVOY_SERVICE="$(kubectl -n envoy-gateway-system get service -o name \
  -l "gateway.envoyproxy.io/owning-gateway-namespace=${NAMESPACE},gateway.envoyproxy.io/owning-gateway-name=payment-ops")"
kubectl -n envoy-gateway-system port-forward "${ENVOY_SERVICE}" "${LOCAL_PORT}:443" >/dev/null &
PORT_FORWARD_PID=$!
for _ in $(seq 1 30); do
  curl -ksf "${BASE_URL}/api/health" >/dev/null && break
  sleep 1
done

step "Health and readiness"
api "${BASE_URL}/api/health" | jq -e '.status == "ok"'
api "${BASE_URL}/api/ready" | jq -e '.status == "ok"'

step "Sign in and load the demo batch"
api -X POST "${BASE_URL}/api/session" -d '{"role":"ops","displayName":"Smoke test"}' | jq -e '.role == "ops"'
api -X POST "${BASE_URL}/api/demo/batch" -d '{}' >/dev/null

step "Wait for a case with a rules proposal"
for _ in $(seq 1 60); do
  rules_case_waiting && break
  sleep 3
done
rules_case_waiting
echo "A rules case is waiting for review"

step "Both case processors started"
for pod in $(kubectl -n "${NAMESPACE}" get pods -l app.kubernetes.io/name=case-processor -o name); do
  kubectl -n "${NAMESPACE}" logs "${pod}" -c case-processor | grep 'Case processor started' >/dev/null
done

step "Rolling restart of the case processor (graceful SIGTERM)"
kubectl -n "${NAMESPACE}" rollout restart deployment/case-processor
kubectl -n "${NAMESPACE}" rollout status deployment/case-processor --timeout=180s

step "Smoke test passed"
