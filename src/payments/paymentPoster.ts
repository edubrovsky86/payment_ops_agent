import { AccountRole } from './accountRole'
import { POSTING_PLANS, transferEntries } from './paymentPostings'

import type { LedgerReader } from '../ledger/ledgerReader'
import type { LedgerTransaction } from '../ledger/ledgerTypes'
import type { LedgerWriter } from '../ledger/ledgerWriter'
import type { RailName } from '../../contract/rails/railName'
import type { AccountId } from '../../contract/ids/entityIds'
import type { PaymentRecord } from './paymentRecord'
import type { PostingStep } from './paymentPostings'

/** The suffix of each rail's system accounts, as seeded (`holds_sepa`, `holds_stable`). */
export const RAIL_ACCOUNT_SUFFIX = {
  sepa: 'sepa',
  stablecoin: 'stable',
} as const satisfies Record<RailName, string>

const SYSTEM_ROLES = [AccountRole.Holds, AccountRole.Suspense, AccountRole.RailSettlement] as const

/**
 * Resolves the accounts of a payment's posting and posts it with its idempotency key. System accounts are read
 * once by `load`, which callers run before opening a database transaction: a transaction holds one pool
 * connection, and a lookup through the pool inside it could wait for a connection that never frees up.
 */
export class PaymentPoster {
  constructor(private readonly _accounts: Pick<LedgerReader, 'getAccountByName'>) {}

  /** Reads the system accounts of every rail. Does nothing once they are loaded. */
  public async load(): Promise<void> {
    if (this._systemAccounts.size > 0) return

    const loaded = new Map<string, AccountId>()

    for (const suffix of Object.values(RAIL_ACCOUNT_SUFFIX)) {
      for (const role of SYSTEM_ROLES) {
        const name = `${role}_${suffix}`
        loaded.set(name, (await this._accounts.getAccountByName(name)).id)
      }
    }

    this._systemAccounts = loaded
  }

  /**
   * Posts one step of the payment lifecycle. Posting a step again returns the original transaction.
   * @param ledger - the ledger to post to, normally bound to the caller's database transaction
   * @param payment - the payment the step belongs to
   * @param step - the step to post
   * @returns the posted transaction
   * @throws Error when `load` has not run
   */
  public post(ledger: LedgerWriter, payment: PaymentRecord, step: PostingStep): Promise<LedgerTransaction> {
    const plan = POSTING_PLANS[step]
    const accounts = { from: this._resolve(payment, plan.from), to: this._resolve(payment, plan.to) }

    return ledger.post({
      entries: transferEntries(accounts, { amount: payment.amount, currency: payment.currency }),
      idempotencyKey: plan.key(payment.id),
      reason: plan.reason,
      reference: { paymentId: payment.id },
    })
  }

  private _resolve(payment: PaymentRecord, role: AccountRole): AccountId {
    if (role === AccountRole.Customer) return payment.debitAccountId

    const id = this._systemAccounts.get(`${role}_${RAIL_ACCOUNT_SUFFIX[payment.rail]}`)
    if (!id) throw new Error('System accounts are not loaded: call load() before opening a transaction')

    return id
  }

  private _systemAccounts = new Map<string, AccountId>()
}
