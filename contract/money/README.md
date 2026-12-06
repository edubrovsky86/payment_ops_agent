# money

Money as integer minor units. Every amount is a branded `MinorUnits` `bigint` paired with its `Currency` (`Money`), never a JS `number` and never without its currency. Amounts cross JSON as canonical decimal strings and are parsed back to `bigint` by Zod. One function formats amounts for display, and one parses decimal text into minor units. Depends on: zod, `contract/errors`.

## Currencies

| Code | Scale | 1 unit is | Notes |
|---|---|---|---|
| `EUR` | 2 | 0.01 EUR (1 cent) | ISO 4217 |
| `USDC` | 6 | 0.000001 USDC | Not an ISO code. The scale is the token contract's decimals |

- `CURRENCY_SCALE` in `currency.ts` is the one source of scales; change it and this table together. The `currency_code` domain (migration 019) lists the currencies in SQL; a new currency needs a migration plus `CURRENCY_SCALE`.
- 1 cent of USDC is 10,000 units.
- Every account and transaction has one currency: no FX, and no posting or fix changes currency.
- The scale belongs to our ledger, not the chain (USDC is 6 decimals on Ethereum, Solana and Base, 18 as Binance-Peg on BNB Chain). The stablecoin rail rejects on-chain amounts finer than the ledger scale instead of rounding.
- `bigint` holds about 9.2 × 10¹⁸ units: 92 billion EUR or 9.2 trillion USDC. An 18-decimal asset would overflow at about 9.2 tokens and need `numeric(78,0)` columns; app code wouldn't change (`pg` parses `numeric` as `BigInt`).
