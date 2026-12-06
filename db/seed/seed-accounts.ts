import { AccountKind } from '../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../contract/money/currency'

import type { Database } from '../../src/db/database'
import type { AccountKind as AccountKindType } from '../../contract/ledger/ledger-enums.consts'
import type { Currency as CurrencyType } from '../../contract/money/currency'

/** An account the seed creates. */
export interface SeedAccount {
  readonly id: string
  readonly name: string
  readonly kind: AccountKindType
  readonly currency: CurrencyType
}

/** Where the demo opening balances come from: one funding account per currency. It ends up negative by the total funded. */
export const FUNDING_ACCOUNTS: Readonly<Record<CurrencyType, string>> = {
  [Currency.Eur]: 'funding_sepa',
  [Currency.Usdc]: 'funding_stable',
}

function systemAccount(name: string, currency: CurrencyType): SeedAccount {
  return { id: name, name, kind: AccountKind.System, currency }
}

const SYSTEM_ACCOUNTS: readonly SeedAccount[] = ['holds', 'suspense', 'rail_settlement', 'funding'].flatMap((role) => [
  systemAccount(`${role}_sepa`, Currency.Eur),
  systemAccount(`${role}_stable`, Currency.Usdc),
])

function customerAccount(name: string, currency: CurrencyType): SeedAccount {
  return { id: name, name, kind: AccountKind.Customer, currency }
}

/** The demo customers and their currency. */
export const CUSTOMER_ACCOUNTS: readonly SeedAccount[] = [
  customerAccount('acme_gmbh_eur', Currency.Eur),
  customerAccount('bluebird_sas_eur', Currency.Eur),
  customerAccount('cobalt_bv_eur', Currency.Eur),
  customerAccount('acme_gmbh_usdc', Currency.Usdc),
  customerAccount('delta_labs_usdc', Currency.Usdc),
]

/**
 * Creates the system accounts of src/ledger/README.md and a handful of customer accounts. Safe to run again:
 * accounts that exist are left as they are.
 * @param db - database client
 */
export async function seedAccounts(db: Database): Promise<void> {
  await db
    .insertInto('accounts')
    .values([...SYSTEM_ACCOUNTS, ...CUSTOMER_ACCOUNTS])
    .onConflict((oc) => oc.column('id').doNothing())
    .execute()
}
