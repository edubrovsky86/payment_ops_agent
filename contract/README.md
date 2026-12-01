# contract
What the server (`src/`) and the UI (`app/`) share, so neither imports the other. It imports nothing from `src/` or `app/` (lint enforces it, and `app/` may import only from here); `src/` modules import from it the same way.

Topic folders, named after the module that used to own the concept:
- `api/`: Zod schemas and inferred types of the `/api` request and response bodies, one file per topic. Amounts travel as decimal strings of minor units and decode to `bigint`.
- `money/`: money as integer minor units. `MinorUnits` and `Currency` (with its scale) make up `Money`, one function formats amounts and one parses them. Never a JS `number`.
- `ids/`, `auth/`, `cases/`, `gateway/`, `ledger/`, `rails/`, `payments/`: the branded ids, enums and schemas that appear in API bodies (case statuses, fix actions, `Proposal`, reason codes, `Role`).
- `errors/`: `AppError`, the request errors that map to HTTP statuses, and `assertNever`. `src/errors` re-exports them.

Outside `api/`, files are grouped by concept: the small enums and schemas of one concept share a file (the case enums, a proposal with its confidence, source and status, all reason codes), and a concept gets a file of its own only when it stands alone.

Add something here only when the UI needs it. A type used by one module stays with that module.

Depends on: zod.
