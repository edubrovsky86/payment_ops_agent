import { AccountRole, RAIL_ACCOUNT_SUFFIX } from './constants'
import { POSTING_PLANS, transferEntries } from './postings'

import type { LedgerReader, LedgerTransaction, LedgerWriter } from '../ledger/types'
import type { AccountId } from '../types/ids'
import type { PostingStep } from './postings'
import type { PaymentRecord } from './types'

/** Resolves the accounts of a payment's posting and posts it with its idempotency key. */
export class PaymentPoster {
  constructor(private readonly _accounts: Pick<LedgerReader, 'getAccountByName'>) {}

  /**
   * Posts one step of the payment lifecycle. Posting a step again returns the original transaction.
   * @param ledger - the ledger to post to, normally bound to the caller's database transaction
   * @param payment - the payment the step belongs to
   * @param step - the step to post
   * @returns the posted transaction
   */
  public async post(ledger: LedgerWriter, payment: PaymentRecord, step: PostingStep): Promise<LedgerTransaction> {
    const plan = POSTING_PLANS[step]
    const accounts = { from: await this._resolve(payment, plan.from), to: await this._resolve(payment, plan.to) }
    return ledger.post({
      entries: transferEntries(accounts, { amount: payment.amount, currency: payment.currency }),
      idempotencyKey: plan.key(payment.id),
      reason: plan.reason,
      reference: { paymentId: payment.id },
    })
  }

  private async _resolve(payment: PaymentRecord, role: AccountRole): Promise<AccountId> {
    if (role === AccountRole.Customer) return payment.debitAccountId
    const account = await this._accounts.getAccountByName(`${role}_${RAIL_ACCOUNT_SUFFIX[payment.rail]}`)
    return account.id
  }
}
