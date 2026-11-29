import { setTimeout as sleep } from 'node:timers/promises'

import { nextStatus } from './lifecycle'
import { openCaseWithTimeout } from './openCaseWithTimeout'
import { PostingStep } from './postings'
import { opensCase, railEventEffect } from './rail-events'
import { retryWithBackoff } from './retryWithBackoff'

import type { Logger } from '../logger'
import type { CaseOpener } from '../cases/types'
import type { Rail, RailEvent } from '../rails/types'
import type { PaymentPoster } from './payment-poster'
import type { RailEventEffect } from './rail-events'
import type { PaymentId } from '../types/ids'
import type { PaymentRecord, PaymentStore, PaymentTransaction } from './paymentStore'

/**
 * A rail event can arrive while the service is still marking the payment `submitted`, so a failed event is
 * tried again: up to 6 attempts, waiting 100 ms and doubling (about 3 s in all), longer than that step takes.
 */
const EVENT_MAX_ATTEMPTS = 6
const EVENT_RETRY_BASE_DELAY_MS = 100

/** What the rail event handler is built from. */
export interface RailEventHandlerDependencies {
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

/**
 * Applies rail events to payments. Every event is recorded under its stable id, so a replayed event changes
 * nothing and posts nothing. A failure or return leaves money in suspense and opens one case.
 */
export class RailEventHandler {
  constructor(private readonly _deps: RailEventHandlerDependencies) {}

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
   * Applies one rail event: records it, moves the payment on, and posts its entries, all in one transaction.
   * Then opens the case of a failed or returned payment. The case is opened again when the event is a replay,
   * which repairs a crash between the commit and the case, because opening is idempotent. One attempt only:
   * the subscription retries, and `PaymentRecovery` covers what is still left.
   * @param event - the rail event
   * @throws NotFoundError when the payment does not exist
   * @throws InvalidPaymentTransitionError when the lifecycle does not allow the event
   * @throws PaymentTimeoutError when the case opener does not answer in time
   */
  public async handle(event: RailEvent): Promise<void> {
    const effect = railEventEffect(event)
    await this._deps.poster.load()
    await this._deps.store.transaction((tx) => this._apply(tx, event, effect))
    if (opensCase(effect)) {
      await openCaseWithTimeout(this._deps.caseOpener, event.paymentId, this._deps.caseOpenTimeoutMs)
    }
  }

  /** Waits until every event received so far has been handled or has used up its attempts. */
  public async drain(): Promise<void> {
    await Promise.all(this._queues.values())
  }

  private _receive(event: RailEvent): void {
    const previous = this._queues.get(event.paymentId) ?? Promise.resolve()
    const next = previous.then(() => this._handleWithRetry(event))
    this._queues.set(event.paymentId, next)
    void next.finally(() => {
      if (this._queues.get(event.paymentId) === next) this._queues.delete(event.paymentId)
    })
  }

  private async _handleWithRetry(event: RailEvent): Promise<void> {
    const context = { railEventId: event.id, paymentId: event.paymentId }
    try {
      await retryWithBackoff(() => this.handle(event), {
        maxAttempts: EVENT_MAX_ATTEMPTS,
        baseDelayMs: EVENT_RETRY_BASE_DELAY_MS,
        delay: this._deps.delay ?? sleep,
        onFailure: (err, attempt) => this._deps.logger.warn({ err, attempt, ...context }, 'Rail event attempt failed'),
      })
    } catch (err) {
      this._deps.logger.error({ err, ...context }, 'Rail event given up, PaymentRecovery will pick it up')
    }
  }

  private async _apply(tx: PaymentTransaction, event: RailEvent, effect: RailEventEffect): Promise<void> {
    const payment = await tx.lockPayment(event.paymentId)
    const isNew = await tx.recordEvent({
      id: event.id,
      paymentId: event.paymentId,
      type: effect.eventType,
      ...(effect.reasonCode === undefined ? {} : { reasonCode: effect.reasonCode }),
      occurredAt: event.occurredAt,
    })
    if (isNew) await this._transition(tx, payment, event)
  }

  private async _transition(tx: PaymentTransaction, payment: PaymentRecord, event: RailEvent): Promise<void> {
    const transition = railEventEffect(event).transition
    if (!transition) return
    const status = nextStatus(payment.status, transition.trigger, payment.rail)
    await this._deps.poster.post(tx.ledger, payment, transition.posting)
    await tx.updateStatus({
      paymentId: payment.id,
      status,
      ...(transition.posting === PostingStep.Settle ? { settledAt: event.occurredAt } : {}),
    })
  }

  /** Events of one payment run one after another, so a return never overtakes its settlement. */
  private readonly _queues = new Map<PaymentId, Promise<void>>()
}
