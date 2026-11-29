import { AccountKind } from '../../src/types/accountKind'
import { Currency } from '../../src/types/money'

import type { Database } from '../../src/db'
import type { AccountKind as AccountKindType } from '../../src/types/accountKind'
import type { Currency as CurrencyType } from '../../src/types/money'

interface SeedAccount {
  readonly id: string
  readonly name: string
  readonly kind: AccountKindType
  readonly currency: CurrencyType
}

const SYSTEM_ACCOUNTS: readonly SeedAccount[] = ['holds', 'suspense', 'rail_settlement'].flatMap((role) => [
  systemAccount(`${role}_sepa`, Currency.Eur),
  systemAccount(`${role}_stable`, Currency.Usdc),
])

const CUSTOMER_ACCOUNTS: readonly SeedAccount[] = [
  customerAccount('acme_gmbh_eur', Currency.Eur),
  customerAccount('bluebird_sas_eur', Currency.Eur),
  customerAccount('cobalt_bv_eur', Currency.Eur),
  customerAccount('acme_gmbh_usdc', Currency.Usdc),
  customerAccount('delta_labs_usdc', Currency.Usdc),
]

/**
 * Creates the system accounts of docs/domain.md and a handful of customer accounts. Safe to run again:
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

function systemAccount(name: string, currency: CurrencyType): SeedAccount {
  return { id: name, name, kind: AccountKind.System, currency }
}

function customerAccount(name: string, currency: CurrencyType): SeedAccount {
  return { id: name, name, kind: AccountKind.Customer, currency }
}
