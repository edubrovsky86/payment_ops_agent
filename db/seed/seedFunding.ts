import { LedgerRepository } from '../../src/ledger/ledger-repository/ledger.repository'
import { accountIdSchema } from '../../contract/ids/entityIds.types'
import { LedgerReason } from '../../contract/ledger/ledgerEnums.consts'
import { Currency } from '../../contract/money/currency'
import { toMinorUnits } from '../../contract/money/minorUnits'
import { CUSTOMER_ACCOUNTS, FUNDING_ACCOUNTS } from './seedAccounts'

import type { Database } from '../../src/db/database'
import type { MinorUnits } from '../../contract/money/minorUnits'

/** What each demo customer starts with: 10,000,000 EUR (scale 2) or 10,000,000 USDC (scale 6), enough for many demo batches. */
const OPENING_BALANCE: Record<Currency, MinorUnits> = {
  [Currency.Eur]: toMinorUnits(1_000_000_000n),
  [Currency.Usdc]: toMinorUnits(10_000_000_000_000n),
}

/**
 * Gives every demo customer an opening balance through the ledger, taken from the funding account of its currency,
 * so the sum of all entries stays zero. Safe to run again: each posting has a fixed idempotency key.
 * @param db - database client, after `seedAccounts`
 */
export async function seedFunding(db: Database): Promise<void> {
  const ledger = new LedgerRepository(db)
  for (const account of CUSTOMER_ACCOUNTS) {
    const amount = OPENING_BALANCE[account.currency]
    await ledger.post({
      idempotencyKey: `seed:funding:${account.id}`,
      reason: LedgerReason.Funding,
      entries: [
        {
          accountId: accountIdSchema.parse(FUNDING_ACCOUNTS[account.currency]),
          amount: toMinorUnits(0n - amount),
          currency: account.currency,
        },
        { accountId: accountIdSchema.parse(account.id), amount, currency: account.currency },
      ],
    })
  }
}
