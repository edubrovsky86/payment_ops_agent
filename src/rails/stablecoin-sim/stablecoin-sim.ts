import { railEventIdSchema } from '../../../contract/ids/entity-ids.types'
import { RailName, STABLECOIN_CONFIRMATIONS } from '../../../contract/rails/rail-types'
import { RefusalReason, RailSubmitResultType } from '../rail.types'
import { NETWORK_DECIMALS, REJECTION_AFTER_CONFIRMATIONS, toRawAmount } from './stablecoin-chain'
import { planOutcome, StablecoinOutcomeType } from './stablecoin-scenario'
import { RailEventType } from '../rail-event.types'

import type { PaymentId } from '../../../contract/ids/entity-ids.types'
import type { Clock } from '../../clock'
import type { DeliversDue, Rail, RailEventListener, RailInstruction, RailSubmitResult } from '../rail.types'
import type { RailEvent } from '../rail-event.types'
import type { StablecoinNetwork } from '../../../contract/rails/rail-types'
import type { StablecoinOutcome, StablecoinScenario } from './stablecoin-scenario'

/** Event kinds in ids: `<paymentId>:<kind>`. */
export const EventKind = {
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
} as const
export type EventKind = (typeof EventKind)[keyof typeof EventKind]

/** Options of `StablecoinSim`. */
export interface StablecoinSimOptions {
  readonly clock: Clock
  readonly scenario: StablecoinScenario
}

/** What the simulated chain holds about a broadcast transaction. */
export interface OnChainTransfer {
  readonly network: StablecoinNetwork
  /** The amount as the token contract counts it. */
  readonly rawAmount: bigint
  /** Confirmations so far. A dropped transaction stops counting before `STABLECOIN_CONFIRMATIONS`. */
  readonly confirmations: number
  /** True once the transfer has `STABLECOIN_CONFIRMATIONS`. A final transfer cannot be recalled. */
  readonly final: boolean
}

interface Transfer {
  readonly network: StablecoinNetwork
  readonly rawAmount: bigint
  readonly submittedAt: number
  /** Confirmations the transaction reaches: all of them when it settles, fewer when it is dropped. */
  readonly maxConfirmations: number
  /** Events not yet delivered, in time order. */
  readonly events: RailEvent[]
}

interface DueEvent {
  readonly transfer: Transfer
  readonly event: RailEvent
}

/** The fields every event of a transfer shares; the id is `<paymentId>:<kind>`. */
function eventBase(
  paymentId: PaymentId,
  kind: EventKind,
  occurredAt: Date,
): Pick<RailEvent, 'id' | 'paymentId' | 'occurredAt'> {
  return { id: railEventIdSchema.parse(`${paymentId}:${kind}`), paymentId, occurredAt }
}

/**
 * Deterministic stablecoin rail. Events are scheduled by `submit` from the scenario and delivered by `deliverDue`
 * once the injected clock has passed their time. Each confirmation takes `confirmationIntervalMs`.
 */
export class StablecoinSim implements Rail, DeliversDue {
  constructor(options: StablecoinSimOptions) {
    this._clock = options.clock
    this._scenario = options.scenario
  }

  public submit(instruction: RailInstruction): Promise<RailSubmitResult> {
    return new Promise((resolve) => {
      resolve(this._submitOnce(instruction))
    })
  }

  public subscribe(listener: RailEventListener): () => void {
    this._listeners.add(listener)
    return () => {
      this._listeners.delete(listener)
    }
  }

  /**
   * Delivers every scheduled event whose time has come, oldest first across all payments. An event leaves the
   * schedule only after every listener has seen it. When a listener throws, the event stays queued (the next call
   * delivers it again, and the later events of the same payment wait behind it), the other payments carry on, and
   * an `AggregateError` with every listener error is thrown at the end.
   */
  public deliverDue(): Promise<void> {
    return new Promise((resolve) => {
      this._deliverDue()
      resolve()
    })
  }

  /**
   * Reads a broadcast transaction from the simulated chain.
   * @param paymentId - the payment
   * @returns the transfer, or undefined when it was never broadcast
   */
  public transferOf(paymentId: PaymentId): OnChainTransfer | undefined {
    const transfer = this._transfers.get(paymentId)
    if (!transfer) return undefined

    const confirmations = this._confirmationsOf(transfer)

    return {
      network: transfer.network,
      rawAmount: transfer.rawAmount,
      confirmations,
      final: confirmations >= STABLECOIN_CONFIRMATIONS,
    }
  }

  private _submitOnce(instruction: RailInstruction): RailSubmitResult {
    const known = this._results.get(instruction.paymentId)
    if (known) return known

    const result = this._broadcast(instruction)

    this._results.set(instruction.paymentId, result)

    return result
  }

  private _broadcast(instruction: RailInstruction): RailSubmitResult {
    const outcome = planOutcome(instruction, this._scenario)
    if (outcome.type === StablecoinOutcomeType.Unbroadcastable)
      return { type: RailSubmitResultType.RailRefused, reason: RefusalReason.InvalidAddress }

    const submittedAt = this._clock.now().getTime()

    this._transfers.set(instruction.paymentId, {
      network: outcome.network,
      rawAmount: toRawAmount(instruction.amount, NETWORK_DECIMALS[outcome.network]),
      submittedAt,
      maxConfirmations:
        outcome.type === StablecoinOutcomeType.Settles
          ? STABLECOIN_CONFIRMATIONS
          : REJECTION_AFTER_CONFIRMATIONS[outcome.reasonCode],
      events: this._schedule(instruction.paymentId, outcome, submittedAt),
    })

    return { type: RailSubmitResultType.RailSubmitted }
  }

  private _schedule(
    paymentId: PaymentId,
    outcome: Exclude<StablecoinOutcome, { type: typeof StablecoinOutcomeType.Unbroadcastable }>,
    submittedAt: number,
  ): RailEvent[] {
    const acceptedAt = this._confirmedAt(submittedAt, 0)
    const accepted: RailEvent = {
      type: RailEventType.RailAccepted,
      ...eventBase(paymentId, EventKind.Accepted, acceptedAt),
    }

    if (outcome.type === StablecoinOutcomeType.Settles) {
      const settledAt = this._confirmedAt(submittedAt, STABLECOIN_CONFIRMATIONS)

      return [accepted, { type: RailEventType.RailSettled, ...eventBase(paymentId, EventKind.Settled, settledAt) }]
    }

    const failedAt = this._confirmedAt(submittedAt, REJECTION_AFTER_CONFIRMATIONS[outcome.reasonCode])

    return [
      accepted,
      {
        type: RailEventType.RailRejected,
        reasonCode: outcome.reasonCode,
        ...eventBase(paymentId, EventKind.Rejected, failedAt),
      },
    ]
  }

  /** When a transfer submitted at `submittedAt` reaches the given number of confirmations. */
  private _confirmedAt(submittedAt: number, confirmations: number): Date {
    return new Date(submittedAt + confirmations * this._scenario.confirmationIntervalMs)
  }

  private _confirmationsOf(transfer: Transfer): number {
    const elapsed = this._clock.now().getTime() - transfer.submittedAt
    return Math.min(transfer.maxConfirmations, Math.floor(elapsed / this._scenario.confirmationIntervalMs))
  }

  private _deliverDue(): void {
    const errors: unknown[] = []
    const blocked = new Set<Transfer>()

    for (const { transfer, event } of this._dueEvents()) {
      if (blocked.has(transfer)) continue

      const failures = this._deliver(event)

      if (failures.length > 0) blocked.add(transfer)
      else transfer.events.shift()

      errors.push(...failures)
    }

    if (errors.length > 0) throw new AggregateError(errors, 'Listeners failed while delivering rail events')
  }

  private _dueEvents(): DueEvent[] {
    const now = this._clock.now().getTime()
    return [...this._transfers.values()]
      .flatMap((transfer) => transfer.events.map((event) => ({ transfer, event })))
      .filter(({ event }) => event.occurredAt.getTime() <= now)
      .sort((a, b) => a.event.occurredAt.getTime() - b.event.occurredAt.getTime())
  }

  private _deliver(event: RailEvent): unknown[] {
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

  public readonly name = RailName.Stablecoin
  private readonly _clock: Clock
  private readonly _scenario: StablecoinScenario
  private readonly _results = new Map<PaymentId, RailSubmitResult>()
  private readonly _transfers = new Map<PaymentId, Transfer>()
  private readonly _listeners = new Set<RailEventListener>()
}
