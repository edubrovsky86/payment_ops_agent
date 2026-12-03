import { setTimeout as sleep } from 'node:timers/promises'

import { PaymentStatus } from '../../../contract/payments/payment'
import { nextStatus } from '../paymentLifecycle'
import { openCaseForPayment } from '../caseOpener'
import { PostingStep } from '../postings/paymentPostings'
import { isPermanentEventFailure, opensCase, railEventEffect } from './railEvents'
import { retryWithBackoff } from '../../async/boundedAsync'

import type { CaseOpener } from '../caseOpener'
import type { Logger } from '../../logger/logger'
import type { Rail } from '../../rails/rail'
import type { RailEvent } from '../../rails/railEvent'
import type { PaymentId } from '../../../contract/ids/entityIds'
import type { PaymentPoster } from '../postings/paymentPostings'
import type { PaymentRecord } from '../paymentRecord'
import type { PaymentStore, PaymentTransaction } from '../paymentStore'

/**
 * The fast path: a failed event is tried again right away, up to 6 attempts, waiting 100 ms and doubling (about
 * 3 s in all). It covers short gaps, such as a settlement that arrives just before the service marks the payment
 * `submitted`. It is not a guarantee: the event is already in the inbox, and `PaymentRecoveryService` replays it from
 * there once the payment can take it.
 */
const EVENT_MAX_ATTEMPTS = 6
const EVENT_RETRY_BASE_DELAY_MS = 100

/**
 * Storing the event in the inbox is what makes it durable, so it is tried for longer than the apply fast path:
 * 8 attempts, waiting 200 ms and doubling (about 25 s in all), which rides out a short database outage. If it
 * still fails the event is lost, because the rail does not send it again.
 */
const INBOX_SAVE_MAX_ATTEMPTS = 8
const INBOX_SAVE_BASE_DELAY_MS = 200

/** What the rail event service is built from. */
export interface RailEventServiceDependencies {
  readonly store: PaymentStore
  readonly poster: PaymentPoster
  readonly caseOpener: CaseOpener
  readonly rails: readonly Rail[]
  readonly logger: Logger
  /** Waits the given time between attempts. Defaults to a timer; tests pass one that returns at once. */
  readonly delay?: (milliseconds: number) => Promise<void>
  /** Overrides `CASE_OPEN_TIMEOUT_MS`. */
  readonly caseOpenTimeoutMs?: number
}

/** A failure or return opens a case, once, and never for a payment whose case is already closed. */
function needsCase(event: RailEvent, payment: PaymentRecord): boolean {
  const inSuspense = payment.status === PaymentStatus.Failed || payment.status === PaymentStatus.Returned
  return opensCase(railEventEffect(event)) && inSuspense && payment.caseOpenedAt === undefined
}

/**
 * Applies rail events to payments. Every event is first stored in the inbox, because the rail does not send it
 * again, and marked applied in the transaction that posts its entries, so a replayed event changes nothing and
 * posts nothing. A failure or return leaves money in suspense and opens one case.
 */
export class RailEventService {
  constructor(private readonly _deps: RailEventServiceDependencies) {}

  /**
   * Subscribes to every rail.
   * @returns a function that stops listening
   */
  public start(): () => void {
    const stops = this._deps.rails.map((rail) => rail.subscribe((event) => this._receive(event)))
    return () => {
      for (const stop of stops) stop()
    }
  }

  /**
   * Applies one rail event: stores it in the inbox (one attempt), then in one transaction records it, moves the payment on,
   * posts its entries and marks it applied. Then opens the case of a failed or returned payment that has none
   * yet, unless the payment is already `resolved`. An event that can never be applied (unknown payment, or a
   * lifecycle step that cannot follow) is discarded and logged once, without an error. One attempt only: the
   * subscription retries, and `PaymentRecoveryService` replays what is left.
   * @param event - the rail event
   * @throws PaymentTimeoutError when the case opener does not answer in time
   * @throws Error when the database fails or an earlier event of the payment is still missing
   */
  public async handle(event: RailEvent): Promise<void> {
    await this._deps.store.saveInboundEvent(event)
    await this._process(event)
  }

  private async _process(event: RailEvent): Promise<void> {
    await this._deps.poster.load()
    const payment = await this._applyOrDiscard(event)

    if (payment && needsCase(event, payment)) {
      await openCaseForPayment({
        opener: this._deps.caseOpener,
        store: this._deps.store,
        paymentId: payment.id,
        ...(this._deps.caseOpenTimeoutMs === undefined ? {} : { timeoutMs: this._deps.caseOpenTimeoutMs }),
      })
    }
  }

  /** Waits until every event received so far has been handled or has used up its attempts. */
  public async drain(): Promise<void> {
    await Promise.all(this._queues.values())
  }

  private _receive(event: RailEvent): void {
    const previous = this._queues.get(event.paymentId) ?? Promise.resolve()

    const next = previous.then(async () => {
      if (await this._storeWithRetry(event)) await this._processWithRetry(event)
    })

    this._queues.set(event.paymentId, next)

    void next.finally(() => {
      if (this._queues.get(event.paymentId) === next) this._queues.delete(event.paymentId)
    })
  }

  /** Durability starts once the insert succeeds. When it never does, the event is lost: logged at error level. */
  private async _storeWithRetry(event: RailEvent): Promise<boolean> {
    const context = { railEventId: event.id, paymentId: event.paymentId }
    try {
      await retryWithBackoff(() => this._deps.store.saveInboundEvent(event), {
        maxAttempts: INBOX_SAVE_MAX_ATTEMPTS,
        baseDelayMs: INBOX_SAVE_BASE_DELAY_MS,
        delay: this._deps.delay ?? sleep,
        onFailure: (err, attempt) => this._deps.logger.warn({ err, attempt, ...context }, 'Inbox insert failed'),
      })
      return true
    } catch (err) {
      this._deps.logger.error({ err, ...context }, 'Rail event lost: it could not be stored in the inbox')
      return false
    }
  }

  private async _processWithRetry(event: RailEvent): Promise<void> {
    const context = { railEventId: event.id, paymentId: event.paymentId }
    try {
      await retryWithBackoff(() => this._process(event), {
        maxAttempts: EVENT_MAX_ATTEMPTS,
        baseDelayMs: EVENT_RETRY_BASE_DELAY_MS,
        delay: this._deps.delay ?? sleep,
        onFailure: (err, attempt) => this._deps.logger.warn({ err, attempt, ...context }, 'Rail event attempt failed'),
      })
    } catch (err) {
      this._deps.logger.error(
        { err, ...context },
        'Rail event kept in the inbox, PaymentRecoveryService will replay it',
      )
    }
  }

  private async _applyOrDiscard(event: RailEvent): Promise<PaymentRecord | undefined> {
    try {
      return await this._deps.store.transaction((tx) => this._apply(tx, event))
    } catch (err) {
      if (!isPermanentEventFailure(err)) throw err

      await this._deps.store.discardInboundEvent(event.id, err instanceof Error ? err.message : 'Not applicable')
      this._deps.logger.warn({ err, railEventId: event.id, paymentId: event.paymentId }, 'Rail event discarded')

      return undefined
    }
  }

  private async _apply(tx: PaymentTransaction, event: RailEvent): Promise<PaymentRecord> {
    const payment = await tx.lockPayment(event.paymentId)
    if (!(await tx.claimInboundEvent(event.id))) return payment

    const effect = railEventEffect(event)

    const isNew = await tx.recordEvent({
      id: event.id,
      paymentId: event.paymentId,
      type: effect.eventType,
      ...(effect.reasonCode === undefined ? {} : { reasonCode: effect.reasonCode }),
      occurredAt: event.occurredAt,
    })

    const result = isNew ? await this._transition(tx, payment, event) : payment

    await tx.markInboundEventApplied(event.id)

    return result
  }

  private async _transition(tx: PaymentTransaction, payment: PaymentRecord, event: RailEvent): Promise<PaymentRecord> {
    const effect = railEventEffect(event)
    if (!effect.transition) return payment

    const status = nextStatus(payment.status, effect.transition.trigger, payment.rail)

    await this._deps.poster.post(tx.ledger, payment, effect.transition.posting)

    await tx.updateStatus({
      paymentId: payment.id,
      status,
      ...(effect.transition.posting === PostingStep.Settle ? { settledAt: event.occurredAt } : {}),
    })

    return { ...payment, status }
  }

  /** Events of one payment run one after another, so a return never overtakes its settlement. */
  private readonly _queues = new Map<PaymentId, Promise<void>>()
}
