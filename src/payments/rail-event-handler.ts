import { opensCase, railEventEffect } from './rail-events'
import { nextStatus } from './lifecycle'
import { PostingStep } from './postings'

import type { Logger } from '../logger'
import type { CaseOpener } from '../cases/types'
import type { Rail, RailEvent } from '../rails/types'
import type { PaymentPoster } from './payment-poster'
import type { RailEventEffect } from './rail-events'
import type { PaymentRecord, PaymentStore, PaymentTransaction } from './types'

/** What the rail event handler is built from. */
export interface RailEventHandlerDependencies {
  readonly store: PaymentStore
  readonly poster: PaymentPoster
  readonly caseOpener: CaseOpener
  readonly rails: readonly Rail[]
  readonly logger: Logger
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
   * which repairs a crash between the commit and the case, because opening is idempotent.
   * @param event - the rail event
   * @throws NotFoundError when the payment does not exist
   * @throws InvalidPaymentTransitionError when the lifecycle does not allow the event
   */
  public async handle(event: RailEvent): Promise<void> {
    const effect = railEventEffect(event)
    await this._deps.store.transaction((tx) => this._apply(tx, event, effect))
    if (opensCase(effect)) await this._deps.caseOpener.openCase(event.paymentId)
  }

  private _receive(event: RailEvent): void {
    this._queue = this._queue
      .then(() => this.handle(event))
      .catch((err: unknown) => {
        this._deps.logger.error({ err, railEventId: event.id, paymentId: event.paymentId }, 'Rail event failed')
      })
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

  /** Events from the rail's listener run one after another, so a return never overtakes its settlement. */
  private _queue: Promise<void> = Promise.resolve()
}
