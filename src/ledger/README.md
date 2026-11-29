# ledger
Contracts of the ledger: `LedgerWriter` (`post`, `reverse`), `LedgerReader` (balances, accounts, transactions), `LedgerReason` and `LedgerKey` (the idempotency keys of docs/domain.md). `types.ts` only for now; the implementation (`postTransaction`, balances, reversal) comes with T1.1. The in-memory mock is `testing/mocks/mock-ledger.ts`. Depends on: types.
