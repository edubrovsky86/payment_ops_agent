# api-client

Typed client for `/api`. Responses are parsed with the Zod schemas from `src/api-contract`, so a response that breaks the contract throws instead of returning unchecked data. Every call has a timeout, and a non-2xx answer becomes an `ApiError` (status, code, message of the API's error body).

- `createApiClient` builds the typed client (the `ApiClient` interface covers session, cases and their actions, overview, ledger, audit and the demo batch). `fetch` is injected, so tests pass a mock and no network.
- Two instances: the browser one (real `fetch` against the same origin, so the session cookie goes along; exposed to client components through a provider and a hook) and the server one for Server Components. The server one calls `/api` of this same process at `internalApiBaseUrl` from `src/config/env.ts` (never a host taken from the request) and forwards the request's `cookie` header, so the call runs as the signed-in user.
- `settleCall.ts` turns one section's call into data or an error message, so a failing section shows its own error state instead of failing the page.
- `idempotencyKeys.ts` decides which idempotency key the next attempt of a change uses: a retry of an identical request after a failure that may not have reached the server reuses the key, any other attempt gets a new one.
