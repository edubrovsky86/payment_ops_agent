import { railEventIdSchema } from '../../types/entityIds'
import { RailName } from '../../types/railName'
import { RefusalReason } from '../rail'
import { StablecoinReasonCode } from '../reasonCodes'
import { toRawAmount } from './rawAmount'
import { StablecoinNetwork } from './stablecoinNetwork'
import { planOutcome } from './stablecoinOutcome'

import type { PaymentId } from '../../types/entityIds'
import type { Clock } from '../../types/clock'
import type { DeliversDue, Rail, RailEventListener, RailInstruction, RailSubmitResult } from '../rail'
import type { RailEvent } from '../railEvent'
import type { StablecoinOutcome } from './stablecoinOutcome'
import type { StablecoinScenario } from './stablecoinScenario'

/** Block confirmations before a transfer is final. Simulated: small, so the demo shows the wait without being slow. */
export const STABLECOIN_CONFIRMATIONS = 3

/**
 * Decimals of the USDC token contract on each network. The Binance-Peg version on BNB Chain has 18, which is
 * why on-chain raw amounts are converted instead of used as ledger units.
 */
export const NETWORK_DECIMALS = {
  [StablecoinNetwork.Ethereum]: 6,
  [StablecoinNetwork.Base]: 6,
  [StablecoinNetwork.Bnb]: 18,
} as const satisfies Record<StablecoinNetwork, number>

/** Event kinds in ids: `<paymentId>:<kind>`. */
export const EventKind = {
  Accepted: 'accepted',
  Settled: 'settled',
  Rejected: 'rejected',
} as const
export type EventKind = (typeof EventKind)[keyof typeof EventKind]

/**
 * Confirmations a transaction has when the chain rejects it. Always below `STABLECOIN_CONFIRMATIONS`: after
 * finality there is no failure event and no recall.
 */
export const REJECTION_AFTER_CONFIRMATIONS = {
  [StablecoinReasonCode.Unconfirmed]: STABLECOIN_CONFIRMATIONS - 1,
  [StablecoinReasonCode.WrongNetwork]: 1,
  [StablecoinReasonCode.AddressFlagged]: 1,
} as const satisfies Record<StablecoinReasonCode, number>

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
    if (outcome.type === 'unbroadcastable') return { type: 'railRefused', reason: RefusalReason.InvalidAddress }
    const submittedAt = this._clock.now().getTime()
    this._transfers.set(instruction.paymentId, {
      network: outcome.network,
      rawAmount: toRawAmount(instruction.amount, NETWORK_DECIMALS[outcome.network]),
      submittedAt,
      maxConfirmations:
        outcome.type === 'settles' ? STABLECOIN_CONFIRMATIONS : REJECTION_AFTER_CONFIRMATIONS[outcome.reasonCode],
      events: this._schedule(instruction.paymentId, outcome, submittedAt),
    })
    return { type: 'railSubmitted' }
  }

  private _schedule(
    paymentId: PaymentId,
    outcome: Exclude<StablecoinOutcome, { type: 'unbroadcastable' }>,
    submittedAt: number,
  ): RailEvent[] {
    const at = (confirmations: number): Date =>
      new Date(submittedAt + confirmations * this._scenario.confirmationIntervalMs)
    const base = (kind: EventKind, occurredAt: Date): Pick<RailEvent, 'id' | 'paymentId' | 'occurredAt'> => ({
      id: railEventIdSchema.parse(`${paymentId}:${kind}`),
      paymentId,
      occurredAt,
    })
    const accepted: RailEvent = { type: 'railAccepted', ...base(EventKind.Accepted, at(0)) }
    if (outcome.type === 'settles') {
      return [accepted, { type: 'railSettled', ...base(EventKind.Settled, at(STABLECOIN_CONFIRMATIONS)) }]
    }
    const failedAt = at(REJECTION_AFTER_CONFIRMATIONS[outcome.reasonCode])
    return [accepted, { type: 'railRejected', reasonCode: outcome.reasonCode, ...base(EventKind.Rejected, failedAt) }]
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
