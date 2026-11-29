import type { LedgerReader } from '../ledger/ledgerReader'
import type { AccountId } from '../types/entityIds'
import type { RailName } from '../types/railName'

/** The system accounts a fix moves money between, for one rail. */
export interface RailAccounts {
  readonly suspense: AccountId
  readonly holds: AccountId
}

/** The suffix of each rail's system accounts, as seeded (`suspense_sepa`, `suspense_stable`). */
const RAIL_ACCOUNT_SUFFIX: Readonly<Record<RailName, string>> = {
  sepa: 'sepa',
  stablecoin: 'stable',
}

/**
 * The suspense and holds accounts of every rail. `load` reads them once, before a database transaction opens: a
 * transaction holds one pool connection, and a lookup through the pool inside it could wait for one that never
 * frees up.
 */
export class RailAccountDirectory {
  constructor(private readonly _reader: Pick<LedgerReader, 'getAccountByName'>) {}

  /** Reads the accounts. Does nothing once they are loaded. */
  public async load(): Promise<void> {
    if (this._accounts.size > 0) return
    const loaded = new Map<RailName, RailAccounts>()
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
  public forRail(rail: RailName): RailAccounts {
    const accounts = this._accounts.get(rail)
    if (!accounts) throw new Error('Rail accounts are not loaded: call load() before opening a transaction')
    return accounts
  }

  private _accounts = new Map<RailName, RailAccounts>()
}
