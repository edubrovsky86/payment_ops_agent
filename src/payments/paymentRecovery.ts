import { openCaseForPayment } from './openCaseForPayment'
import { runWithConcurrency } from './runWithConcurrency'

import type { CaseOpener } from './caseOpener'
import type { Logger } from '../logger'
import type { Clock } from '../types/clock'
import type { PaymentId } from '../../contract/ids/entityIds'
import type { MalformedInboundEvent, PendingInboundEvent } from './inboundEvent'
import type { PaymentRecord } from './paymentRecord'
import type { PaymentStore } from './paymentStore'
import type { RailEvent } from '../rails/railEvent'

/**
 * A payment that has been `created` this long was not sent, because the call to the rail is made right after
 * the hold. It is well above the 10 s the rail call may take, so a payment still being sent is left alone.
 */
export const STUCK_CREATED_AFTER_MS = 30_000

/**
 * An inbox event this old has outlived the handler's own retries (about 3 s), so it is replayed. It is also
 * past the rail call's 10 s limit, which is how long a payment can stay `created` while its events arrive.
 */
export const REPLAY_EVENT_AFTER_MS = 15_000

/**
 * An event that keeps failing is given up on after this many failed replays. Twenty tries over minutes or hours,
 * depending on how often the ticker calls recovery, outlast any outage that clears by itself.
 */
export const MAX_REPLAY_ATTEMPTS = 20

/** An event still pending after a day is given up on, whatever its attempts: an operator has to look at it. */
export const MAX_PENDING_AGE_MS = 24 * 60 * 60 * 1000

/** Why a discarded inbox row was given up on. Stored values never change. */
const DiscardReason = {
  Stuck: 'stuck',
  Malformed: 'malformed',
} as const

/** The most payments or events one run takes of each kind, so a backlog is worked off over several runs. */
export const RECOVERY_BATCH_SIZE = 100

/** How many payments are repaired at once. Small, because each repair holds a database connection. */
export const RECOVERY_CONCURRENCY = 4

/** Sends a payment that is still `created` to its rail. Implemented by `PaymentService`. */
export interface CreatedPaymentSubmitter {
  /**
   * Sends the payment to its rail.
   * @param payment - a payment in `created`
   * @returns the payment as it stands afterwards
   */
  submitCreated(payment: PaymentRecord): Promise<PaymentRecord>
}

/** Applies a rail event. Implemented by `RailEventHandler`. */
export interface RailEventReplayer {
  /**
   * Applies the event, stored or not. Applying an applied event changes nothing.
   * @param event - the rail event
   */
  handle(event: RailEvent): Promise<void>
}

/** What the recovery needs. */
export interface PaymentRecoveryDependencies {
  readonly store: PaymentStore
  readonly submitter: CreatedPaymentSubmitter
  readonly replayer: RailEventReplayer
  readonly caseOpener: CaseOpener
  readonly clock: Clock
  readonly logger: Logger
  /** Overrides `CASE_OPEN_TIMEOUT_MS`. */
  readonly caseOpenTimeoutMs?: number
}

/** How much a recovery run did. */
export interface PaymentRecoveryResult {
  /** True when another run was still going, so this call did nothing. */
  readonly skipped: boolean
  readonly resubmitted: number
  readonly eventsReplayed: number
  readonly casesConfirmed: number
}

const SKIPPED: PaymentRecoveryResult = { skipped: true, resubmitted: 0, eventsReplayed: 0, casesConfirmed: 0 }

/**
 * The guaranteed repair for what a crash, an outage or a slow rail leaves behind, in this order: payments stuck
 * in `created` are sent again, rail events that were never applied are replayed from the inbox, and failed or
 * returned payments without a known case get their case. Every step is idempotent, so a ticker can call it
 * often.
 */
export class PaymentRecovery {
  constructor(private readonly _deps: PaymentRecoveryDependencies) {}

  /**
   * Runs the repair steps once. A run in progress makes the next call return at once. One failing payment is
   * logged and does not stop the others. The summary is logged.
   * @returns what the run did
   */
  public async recoverStuckPayments(): Promise<PaymentRecoveryResult> {
    if (this._running) return SKIPPED

    this._running = true

    try {
      const resubmitted = await this._step('resubmit stuck payments', () => this._resubmitStuck())
      const eventsReplayed = await this._step('replay inbox events', () => this._replayInbox())
      const casesConfirmed = await this._step('confirm cases', () => this._confirmCases())
      const result = { skipped: false, resubmitted, eventsReplayed, casesConfirmed }

      this._deps.logger.info(result, 'Payment recovery finished')

      return result
    } finally {
      this._running = false
    }
  }

  /** A failing step is logged and counts as zero, so the steps after it still run. */
  private async _step(name: string, run: () => Promise<number>): Promise<number> {
    try {
      return await run()
    } catch (err) {
      this._deps.logger.error({ err, step: name }, 'Payment recovery step failed')
      return 0
    }
  }

  private async _resubmitStuck(): Promise<number> {
    const cutoff = new Date(this._deps.clock.now().getTime() - STUCK_CREATED_AFTER_MS)
    const stuck = await this._deps.store.listCreatedBefore(cutoff, RECOVERY_BATCH_SIZE)

    return this._count(stuck, 'Resubmit failed', async (payment) => {
      const result = await this._deps.submitter.submitCreated(payment)
      return result.status !== payment.status
    })
  }

  private async _replayInbox(): Promise<number> {
    const cutoff = new Date(this._deps.clock.now().getTime() - REPLAY_EVENT_AFTER_MS)
    const page = await this._deps.store.listPendingEvents(cutoff, RECOVERY_BATCH_SIZE)

    for (const row of page.malformed) await this._discardMalformed(row)

    const byPayment = new Map<PaymentId, PendingInboundEvent[]>()

    for (const pending of page.events) {
      const key = pending.event.paymentId
      byPayment.set(key, [...(byPayment.get(key) ?? []), pending])
    }

    return this._count([...byPayment.values()], 'Event replay failed', (pending) => this._replayInOrder(pending))
  }

  private async _discardMalformed(row: MalformedInboundEvent): Promise<void> {
    await this._deps.store.discardInboundEvent(row.id, DiscardReason.Malformed)
    this._deps.logger.error({ railEventId: row.id, error: row.error }, 'Inbox event discarded: malformed payload')
  }

  /** Replays one payment's events in arrival order and stops at the first failure, so none overtakes another. */
  private async _replayInOrder(events: readonly PendingInboundEvent[]): Promise<boolean> {
    for (const pending of events) {
      try {
        await this._deps.replayer.handle(pending.event)
      } catch (err) {
        await this._recordFailure(pending, err)
        throw err
      }
    }
    return true
  }

  private async _recordFailure(pending: PendingInboundEvent, err: unknown): Promise<void> {
    const message = err instanceof Error ? err.message : 'Replay failed'
    const attempts = await this._deps.store.recordReplayFailure(pending.event.id, message)
    const age = this._deps.clock.now().getTime() - pending.receivedAt.getTime()
    if (attempts < MAX_REPLAY_ATTEMPTS && age < MAX_PENDING_AGE_MS) return

    await this._deps.store.discardInboundEvent(pending.event.id, DiscardReason.Stuck)

    this._deps.logger.error(
      { err, railEventId: pending.event.id, paymentId: pending.event.paymentId, attempts },
      'Inbox event discarded as stuck: needs an operator',
    )
  }

  private async _confirmCases(): Promise<number> {
    const awaitingCase = await this._deps.store.listAwaitingCase(RECOVERY_BATCH_SIZE)
    return this._count(awaitingCase, 'Case confirmation failed', async (payment) => {
      await openCaseForPayment({
        opener: this._deps.caseOpener,
        store: this._deps.store,
        paymentId: payment.id,
        ...(this._deps.caseOpenTimeoutMs === undefined ? {} : { timeoutMs: this._deps.caseOpenTimeoutMs }),
      })
      return true
    })
  }

  /** Runs `action` on every item with bounded concurrency, logs a failure and counts the successes. */
  private async _count<T>(
    items: readonly T[],
    failureMessage: string,
    action: (item: T) => Promise<boolean>,
  ): Promise<number> {
    let successes = 0

    await runWithConcurrency(items, RECOVERY_CONCURRENCY, async (item) => {
      try {
        if (await action(item)) successes += 1
      } catch (err) {
        this._deps.logger.warn({ err }, failureMessage)
      }
    })

    return successes
  }

  private _running = false
}
