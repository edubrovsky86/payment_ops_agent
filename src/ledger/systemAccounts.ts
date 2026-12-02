import type { LedgerReader } from './ledger'
import type { AccountId } from '../../contract/ids/entityIds'
import type { RailName } from '../../contract/rails/railTypes'

/** The account roles postings move money between: the customer's account and each rail's system accounts. */
export const AccountRole = {
  Customer: 'customer',
  Holds: 'holds',
  Suspense: 'suspense',
  RailSettlement: 'rail_settlement',
} as const
export type AccountRole = (typeof AccountRole)[keyof typeof AccountRole]

/** The suffix of each rail's system accounts, as seeded (`holds_sepa`, `holds_stable`). */
export const RAIL_ACCOUNT_SUFFIX: Readonly<Record<RailName, string>> = {
  sepa: 'sepa',
  stablecoin: 'stable',
}

/** A rail's suspense and holds accounts, the two a gateway fix moves money between. */
export interface SuspenseAndHoldAccounts {
  readonly suspense: AccountId
  readonly holds: AccountId
}

/**
 * The suspense and holds accounts of every rail. `load` reads them once, before a database transaction opens: a
 * transaction holds one pool connection, and a lookup through the pool inside it could wait for one that never
 * frees up.
 */
export class RailAccountDirectory {
  constructor(private readonly _reader: LedgerReader) {}

  /** Reads the accounts. Does nothing once they are loaded. */
  public async load(): Promise<void> {
    if (this._accounts.size > 0) return

    const loaded = new Map<RailName, SuspenseAndHoldAccounts>()

    for (const [rail, suffix] of Object.entries(RAIL_ACCOUNT_SUFFIX) as [RailName, string][]) {
      const suspense = await this._reader.getAccountByName(`suspense_${suffix}`)
      const holds = await this._reader.getAccountByName(`holds_${suffix}`)

      loaded.set(rail, { suspense: suspense.id, holds: holds.id })
    }

    this._accounts = loaded
  }

  /**
   * The accounts of a rail.
   * @param rail - the payment's rail
   * @returns its suspense and holds accounts
   * @throws Error when `load` has not run
   */
  public forRail(rail: RailName): SuspenseAndHoldAccounts {
    const accounts = this._accounts.get(rail)

    if (!accounts) throw new Error('Rail accounts are not loaded: call load() before opening a transaction')

    return accounts
  }

  private _accounts = new Map<RailName, SuspenseAndHoldAccounts>()
}
