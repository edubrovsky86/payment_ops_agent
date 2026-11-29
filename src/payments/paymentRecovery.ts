import { openCaseWithTimeout } from './openCaseWithTimeout'

import type { CaseOpener } from '../cases/types'
import type { Logger } from '../logger'
import type { Clock } from '../types/clock'
import type { PaymentRecord, PaymentStore } from './paymentStore'

/**
 * A payment that has been `created` this long was not sent, because the call to the rail is made right after
 * the hold. It is well above the 10 s the rail call may take, so a payment still being sent is left alone.
 */
export const STUCK_CREATED_AFTER_MS = 30_000

/** Sends a payment that is still `created` to its rail. Implemented by `PaymentService`. */
export interface CreatedPaymentSubmitter {
  /**
   * Sends the payment to its rail.
   * @param payment - a payment in `created`
   * @returns the payment as it stands afterwards
   */
  submitCreated(payment: PaymentRecord): Promise<PaymentRecord>
}

/** What the recovery needs. */
export interface PaymentRecoveryDependencies {
  readonly store: PaymentStore
  readonly submitter: CreatedPaymentSubmitter
  readonly caseOpener: CaseOpener
  readonly clock: Clock
  readonly logger: Logger
  /** Overrides `CASE_OPEN_TIMEOUT_MS`. */
  readonly caseOpenTimeoutMs?: number
}

/** How much a recovery run did. */
export interface PaymentRecoveryResult {
  readonly resubmitted: number
  readonly casesConfirmed: number
}

/**
 * Repairs what a crash or an outage leaves behind: payments stuck in `created` and failed or returned payments
 * without a case. Both steps are idempotent, so the run can happen on every tick of a ticker.
 */
export class PaymentRecovery {
  constructor(private readonly _deps: PaymentRecoveryDependencies) {}

  /**
   * Sends payments left in `created` for longer than `STUCK_CREATED_AFTER_MS` to their rail again, and calls
   * `CaseOpener.openCase` again for every failed or returned payment. One failing payment is logged and does not
   * stop the others.
   * @returns how many payments were sent again and how many cases were confirmed
   */
  public async recoverStuckPayments(): Promise<PaymentRecoveryResult> {
    const cutoff = new Date(this._deps.clock.now().getTime() - STUCK_CREATED_AFTER_MS)
    const stuck = await this._deps.store.listCreatedBefore(cutoff)
    const resubmitted = await this._countSuccesses(stuck, (payment) => this._resubmit(payment), 'Resubmit failed')
    const awaitingCase = await this._deps.store.listAwaitingCase()
    const casesConfirmed = await this._countSuccesses(
      awaitingCase,
      (payment) => this._confirmCase(payment),
      'Case confirmation failed',
    )
    return { resubmitted, casesConfirmed }
  }

  private async _resubmit(payment: PaymentRecord): Promise<boolean> {
    const result = await this._deps.submitter.submitCreated(payment)
    return result.status !== payment.status
  }

  private async _confirmCase(payment: PaymentRecord): Promise<boolean> {
    await openCaseWithTimeout(this._deps.caseOpener, payment.id, this._deps.caseOpenTimeoutMs)
    return true
  }

  private async _countSuccesses(
    payments: readonly PaymentRecord[],
    action: (payment: PaymentRecord) => Promise<boolean>,
    failureMessage: string,
  ): Promise<number> {
    let successes = 0
    for (const payment of payments) {
      try {
        if (await action(payment)) successes += 1
      } catch (err) {
        this._deps.logger.warn({ err, paymentId: payment.id }, failureMessage)
      }
    }
    return successes
  }
}
