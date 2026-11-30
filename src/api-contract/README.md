# api-contract
Zod schemas and inferred types of the `/api` request and response bodies, one file per topic (cases, ledger, audit, evals, overview, demo, error body), shared by the Express routes (`src/server/`) and the Next UI (`app/`). Amounts travel as decimal strings of minor units and decode to `bigint`; `z.encode` goes back. Entry point: `index.ts` (re-exports only).

Depends on: zod and the modules that own the enums and ids the bodies carry (`types`, `money`, `cases`, `gateway`, `ledger`, `rails`).
