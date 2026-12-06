import { RailName } from '../../../contract/rails/rail-types'
import { railEventIdSchema } from '../../../contract/ids/entity-ids.types'
import { outcomeFor } from './sepa-scenario/sepa-scenario'
import { SepaOutcomeType } from './sepa-scenario/sepa-outcome.types'
import { RailSubmitResultType } from '../rail.types'
import { RailEventType } from '../rail-event.types'
import { assertNever } from '../../../contract/errors/assert-never'

import type { Clock } from '../../clock'
import type { PaymentId } from '../../../contract/ids/entity-ids.types'
import type { ReasonCode } from '../../../contract/rails/reason-codes'
import type { DeliversDue, Rail, RailEventListener, RailInstruction, RailSubmitResult } from '../rail.types'
import type { RailEvent } from '../rail-event.types'
import type { SepaOutcome } from './sepa-scenario/sepa-outcome.types'
import type { SepaScenario } from './sepa-scenario/sepa-scenario'

/** Rail event kinds. They are part of the stable event ids. */
export const SepaEventKind = {
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
  Returned: 'returned',
} as const
export type SepaEventKind = (typeof SepaEventKind)[keyof typeof SepaEventKind]

/** Options of `SepaSimRail`. */
export interface SepaSimRailOptions {
  readonly clock: Clock
  readonly scenario: SepaScenario
}

/** An event waiting for its time. */
interface ScheduledEvent {
  readonly dueAt: number
  readonly event: RailEvent
}

/**
 * Deterministic SEPA simulator. A scenario decides each payment's outcome, and the injected clock decides when
 * events happen. Events are delivered by `deliverDue`, which the caller runs (a poller in the server, or a test
 * after moving the mock clock). The simulator starts no timers.
 */
export class SepaSimRail implements Rail, DeliversDue {
  constructor(options: SepaSimRailOptions) {
    this._clock = options.clock
    this._scenario = options.scenario
  }

  public submit(instruction: RailInstruction): Promise<RailSubmitResult> {
    const outcome = outcomeFor(this._scenario, instruction)

    if (outcome.type === SepaOutcomeType.Refuse) {
      return Promise.resolve({ type: RailSubmitResultType.RailRefused, reason: outcome.reason })
    }

    if (!this._submitted.has(instruction.paymentId)) {
      this._submitted.add(instruction.paymentId)
      this._schedule(instruction.paymentId, outcome)
    }

    return Promise.resolve({ type: RailSubmitResultType.RailSubmitted })
  }

  public subscribe(listener: RailEventListener): () => void {
    this._listeners.add(listener)
    return () => {
      this._listeners.delete(listener)
    }
  }

  /**
   * Delivers every event whose time has come, oldest first.
   * @returns when all listeners have been called
   */
  public deliverDue(): Promise<void> {
    return new Promise<void>((resolve) => {
      this._deliverNow()
      resolve()
    })
  }

  private _deliverNow(): void {
    const now = this._clock.now().getTime()
    const due = this._scheduled.filter((scheduled) => scheduled.dueAt <= now).sort((a, b) => a.dueAt - b.dueAt)
    const errors: unknown[] = []

    for (const scheduled of due) {
      const failures = this._notify(scheduled.event)
      if (failures.length === 0) this._scheduled = this._scheduled.filter((candidate) => candidate !== scheduled)

      errors.push(...failures)
    }

    if (errors.length > 0) throw new AggregateError(errors, 'Some rail event listeners failed')
  }

  private _notify(event: RailEvent): unknown[] {
    const failures: unknown[] = []

    for (const listener of this._listeners) {
      try {
        listener(event)
      } catch (error) {
        failures.push(error)
      }
    }

    return failures
  }

  private _schedule(
    paymentId: PaymentId,
    outcome: Exclude<SepaOutcome, { type: typeof SepaOutcomeType.Refuse }>,
  ): void {
    const submittedAt = this._clock.now().getTime()

    this._add(submittedAt, {
      type: RailEventType.RailAccepted,
      ...this._base(paymentId, SepaEventKind.Accepted, submittedAt),
    })
    const settledAt = submittedAt + outcome.delayMs

    switch (outcome.type) {
      case SepaOutcomeType.Settle:
        this._add(settledAt, {
          type: RailEventType.RailSettled,
          ...this._base(paymentId, SepaEventKind.Settled, settledAt),
        })
        break
      case SepaOutcomeType.Reject:
        this._add(settledAt, this._rejected(paymentId, outcome.reasonCode, settledAt))
        break
      case SepaOutcomeType.SettleThenReturn: {
        const returnedAt = settledAt + outcome.returnDelayMs

        this._add(settledAt, {
          type: RailEventType.RailSettled,
          ...this._base(paymentId, SepaEventKind.Settled, settledAt),
        })

        this._add(returnedAt, {
          type: RailEventType.RailReturned,
          reasonCode: outcome.reasonCode,
          ...this._base(paymentId, SepaEventKind.Returned, returnedAt),
        })

        break
      }
      default:
        return assertNever(outcome)
    }
  }

  private _rejected(paymentId: PaymentId, reasonCode: ReasonCode, at: number): RailEvent {
    return { type: RailEventType.RailRejected, reasonCode, ...this._base(paymentId, SepaEventKind.Rejected, at) }
  }

  private _add(dueAt: number, event: RailEvent): void {
    this._scheduled.push({ dueAt, event })
  }

  private _base(
    paymentId: PaymentId,
    kind: SepaEventKind,
    at: number,
  ): Pick<RailEvent, 'id' | 'paymentId' | 'occurredAt'> {
    return { id: railEventIdSchema.parse(`${paymentId}:${kind}`), paymentId, occurredAt: new Date(at) }
  }

  public readonly name = RailName.Sepa
  private readonly _clock: Clock
  private readonly _scenario: SepaScenario
  private readonly _submitted = new Set<PaymentId>()
  private readonly _listeners = new Set<RailEventListener>()
  private _scheduled: ScheduledEvent[] = []
}
