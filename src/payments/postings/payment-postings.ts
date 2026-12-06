import { LedgerKey } from '../../ledger'
import { transferEntries } from '../../ledger'
import { AccountRole } from '../../ledger'
import { RAIL_ACCOUNT_SUFFIX } from '../../ledger'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'

import type { LedgerReader, LedgerTransaction, LedgerWriter } from '../../ledger'
import type { AccountId, PaymentId } from '../../../contract/ids/entity-ids.types'
import type { PaymentRecord } from '../payment-record.types'

/** The postings of a payment's lifecycle (src/ledger/README.md, Postings). */
export const PostingStep = {
  Hold: 'hold',
  Release: 'release',
  Settle: 'settle',
  Fail: 'fail',
  Return: 'return',
} as const
export type PostingStep = (typeof PostingStep)[keyof typeof PostingStep]

/** Where a step moves the money, why, and the idempotency key that makes it post once. */
export interface PostingPlan {
  readonly from: AccountRole
  readonly to: AccountRole
  readonly reason: LedgerReason
  readonly key: (paymentId: PaymentId) => string
}

/** One plan per step, as in the Postings table of src/ledger/README.md. */
export const POSTING_PLANS: Readonly<Record<PostingStep, PostingPlan>> = {
  [PostingStep.Hold]: {
    from: AccountRole.Customer,
    to: AccountRole.Holds,
    reason: LedgerReason.PaymentHold,
    key: LedgerKey.hold,
  },
  [PostingStep.Release]: {
    from: AccountRole.Holds,
    to: AccountRole.Customer,
    reason: LedgerReason.PaymentRelease,
    key: LedgerKey.release,
  },
  [PostingStep.Settle]: {
    from: AccountRole.Holds,
    to: AccountRole.RailSettlement,
    reason: LedgerReason.PaymentSettle,
    key: LedgerKey.settle,
  },
  [PostingStep.Fail]: {
    from: AccountRole.Holds,
    to: AccountRole.Suspense,
    reason: LedgerReason.PaymentFail,
    key: LedgerKey.fail,
  },
  [PostingStep.Return]: {
    from: AccountRole.RailSettlement,
    to: AccountRole.Suspense,
    reason: LedgerReason.PaymentReturn,
    key: LedgerKey.return,
  },
}

const SYSTEM_ROLES = [AccountRole.Holds, AccountRole.Suspense, AccountRole.RailSettlement] as const

/**
 * Resolves the accounts of a payment's posting and posts it with its idempotency key. System accounts are read
 * once by `load`, which callers run before opening a database transaction: a transaction holds one pool
 * connection, and a lookup through the pool inside it could wait for a connection that never frees up.
 */
export class PaymentPoster {
  constructor(private readonly _accounts: LedgerReader) {}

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
