/* global __ENV, __VU, __ITER -- globals the k6 runtime provides */
// k6 script: the read-only journey of a reviewer. Run it with `npm run load` (see tests/load/README.md).
// It never approves, rejects or loads a batch, so it changes no data (each VU only receives a login cookie).
import http from 'k6/http'
import { check, group, sleep } from 'k6'
import { Rate } from 'k6/metrics'

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000'
const VUS = Number(__ENV.VUS || 20)
const DURATION = __ENV.DURATION || '30s'
const THINK_TIME_S = 0.5
const SESSION_COOKIE_NAME = 'session'
const JSON_HEADERS = { headers: { 'Content-Type': 'application/json' } }

const failures = new Rate('journey_failures')

export const options = {
  noCookiesReset: true,
  scenarios: {
    reviewers: { executor: 'constant-vus', vus: VUS, duration: DURATION },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
    journey_failures: ['rate<0.01'],
  },
}

function loginBody(displayName) {
  return JSON.stringify({ role: 'compliance', displayName })
}

// The session cookie is Secure in production, and k6 drops a Secure cookie received over plain http (browsers
// keep it on localhost). So the cookie is copied into the VU's jar by hand.
function keepSessionCookie(res) {
  const cookie = res.cookies[SESSION_COOKIE_NAME]
  if (cookie && cookie.length > 0) http.cookieJar().set(BASE_URL, SESSION_COOKIE_NAME, cookie[0].value)
}

// Every VU has its own cookie jar, so each one logs in once (as compliance, so every case is visible).
function login() {
  const res = http.post(`${BASE_URL}/api/session`, loginBody(`load-${__VU}`), JSON_HEADERS)
  keepSessionCookie(res)
  const ok = check(res, { 'login is 200': (r) => r.status === 200 })
  failures.add(!ok)
  return ok
}

function get(path, name) {
  const res = http.get(`${BASE_URL}${path}`, { tags: { name } })
  const ok = check(res, { [`${name} is 200`]: (r) => r.status === 200 })
  failures.add(!ok)
  return res
}

export function setup() {
  const res = http.post(`${BASE_URL}/api/session`, loginBody('load-setup'), JSON_HEADERS)
  if (res.status !== 200) throw new Error(`Cannot log in (status ${res.status}). Is the server running at ${BASE_URL}?`)
  keepSessionCookie(res)
  const ids = http
    .get(`${BASE_URL}/api/cases`)
    .json('cases')
    .map((c) => c.id)
  if (ids.length === 0) throw new Error('No cases to read. Load the demo batch in the UI first (see the README).')
  return { caseIds: ids }
}

export default function journey(data) {
  if (__ITER === 0 && !login()) return

  group('overview', () => get('/api/overview', 'overview'))
  group('queue', () => get('/api/cases', 'cases'))
  group('case detail', () => {
    const id = data.caseIds[Math.floor(Math.random() * data.caseIds.length)]
    get(`/api/cases/${id}`, 'case')
  })
  sleep(THINK_TIME_S)
}
