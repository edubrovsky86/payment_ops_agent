import type { RailName } from '../../contract/rails/railName'
import type { Party } from '../../contract/rails/party'
import type { PaymentId } from '../../contract/ids/entityIds'
import type { Currency } from '../../contract/money/currency'
import type { MinorUnits } from '../../contract/money/minorUnits'
import type { RailEvent } from './railEvent'

/** A payment rail. A simulator today, a real rail later, with the same interface. */
export interface Rail {
  /** The rail's name. */
  readonly name: RailName

  /**
   * Sends a payment. Submitting the same `paymentId` again changes nothing and emits no new events.
   * Events follow through `subscribe`: `railAccepted`, then `railSettled` or `railRejected`, and for SEPA
   * possibly `railReturned` later.
   * @param instruction - the payment to send
   * @returns whether the rail took it, or refused it before it left (so it never became a failed payment)
   */
  submit(instruction: RailInstruction): Promise<RailSubmitResult>

  /**
   * Listens to the rail's events. Events can be delivered more than once, and each has a stable `id`.
   * @param listener - called with every event
   * @returns a function that stops the listening
   */
  subscribe(listener: RailEventListener): () => void
}

/** What a rail needs to send a payment. */
export interface RailInstruction {
  readonly paymentId: PaymentId
  readonly amount: MinorUnits
  readonly currency: Currency
  readonly debtor: Party
  readonly creditor: Party
  readonly remittanceText: string
}

/** Callback for rail events. */
export type RailEventListener = (event: RailEvent) => void

/** Answer of `Rail.submit`. */
export type RailSubmitResult = RailSubmitted | RailRefused

/** Tags of `RailSubmitResult`. */
export const RailSubmitResultType = {
  RailSubmitted: 'railSubmitted',
  RailRefused: 'railRefused',
} as const

/** The rail took the payment. */
export interface RailSubmitted {
  readonly type: typeof RailSubmitResultType.RailSubmitted
}

/** The rail stopped the payment before it left. The payment becomes `rejected`, with no case. */
export interface RailRefused {
  readonly type: typeof RailSubmitResultType.RailRefused
  readonly reason: RefusalReason
}

/** Why a rail refuses before sending. Stored values never change. */
export const RefusalReason = {
  InvalidAddress: 'invalid_address',
  CutoffMissed: 'cutoff_missed',
} as const
export type RefusalReason = (typeof RefusalReason)[keyof typeof RefusalReason]

/**
 * Implemented by the simulators. A ticker calls it on a schedule to deliver the events whose time has come,
 * because a simulated rail has no clock of its own.
 */
export interface DeliversDue {
  deliverDue(): Promise<void>
}
