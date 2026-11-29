# api-client

Typed client for `/api`. Responses are parsed with the Zod schemas from `src/types`.

Fixture mode (`fixtureData.ts`, `fixtureFetch.ts`, `fixtureApiClient.ts`) is test-only and removed in T4.1. To remove it:

- swap the fixture client for `createApiClient` with real `fetch` in `ApiClientProvider.tsx` and `serverApiClient.ts`
- delete the three fixture files
- rewrite the tests that use `createFixtureApiClient`: `__tests__/apiClient.test.ts` and `cases/__tests__/caseLogic.test.ts`
