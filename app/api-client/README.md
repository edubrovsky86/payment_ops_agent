# api-client

Typed client for `/api`. Responses are parsed with the Zod schemas from `src/api-contract`, so a response that breaks the contract throws instead of returning unchecked data. Every call has a timeout, and a non-2xx answer becomes an `ApiError` (status, code, message of the API's error body).

- `apiClient.ts`: `createApiClient({ fetch, baseUrl, cookie?, timeoutMs? })` and the `ApiClient` interface: session (`getSession`, `login`, `logout`), cases (`listCases`, `getCase`, `approveCase`, `rejectCase`, `submitProposal`, `replyToCase`), `getOverview`, `getAccounts`, `getTransactions({ caseId? })`, `getAudit`, `loadDemoBatch`. `fetch` is injected, so tests pass a mock `fetch` and no network.
- `browserApiClient.ts` / `ApiClientProvider.tsx` / `useApiClient.ts`: the client of client components, real `fetch` against the same origin (the browser sends the session cookie).
- `serverApiClient.ts`: the client of Server Components. It calls `/api` of this same process at `http://127.0.0.1:<PORT>` (`internalApiBaseUrl` in `src/config/env.ts`, never a host taken from the request) and forwards the request's `cookie` header, so the call runs as the signed-in user.
- `settleCall.ts`: turns one section's call into data or an error message, so a failing section shows its own error state instead of failing the page.
- `idempotencyKeys.ts`: which idempotency key the next attempt of a change uses. A retry of an identical request after a failure that may not have reached the server reuses the key, any other attempt gets a new one. Used by the case actions and by "Load demo batch".
- `ApiError.ts`: `ApiError` and `describeError` (the API's message, or a generic one).
