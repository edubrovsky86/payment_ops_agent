import type { RailName } from '../types/constants'
import type { Party } from '../types/evidence'
import type { PaymentId, RailEventId } from '../types/ids'
import type { Currency, MinorUnits } from '../types/money'
import type { ReasonCode } from './reason-codes'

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

/** The rail took the payment. */
export interface RailSubmitted {
  readonly type: 'railSubmitted'
}

/** The rail stopped the payment before it left. The payment becomes `rejected`, with no case. */
export interface RailRefused {
  readonly type: 'railRefused'
  readonly reason: RefusalReason
}

/** Why a rail refuses before sending. Stored values never change. */
export const RefusalReason = {
  InvalidAddress: 'invalid_address',
  CutoffMissed: 'cutoff_missed',
} as const
export type RefusalReason = (typeof RefusalReason)[keyof typeof RefusalReason]

/** A message from the rail about a payment. */
export type RailEvent = RailAccepted | RailSettled | RailRejected | RailReturned

/** The rail accepted the payment. */
export interface RailAccepted extends RailEventBase {
  readonly type: 'railAccepted'
}

/** The rail confirmed the payment (SEPA settlement message, or stablecoin finality). */
export interface RailSettled extends RailEventBase {
  readonly type: 'railSettled'
}

/** The rail rejected the payment after accepting it. */
export interface RailRejected extends RailEventBase {
  readonly type: 'railRejected'
  readonly reasonCode: ReasonCode
}

/** SEPA only: a settled payment came back from the beneficiary bank. */
export interface RailReturned extends RailEventBase {
  readonly type: 'railReturned'
  readonly reasonCode: ReasonCode
}

/** Fields every rail event has. */
export interface RailEventBase {
  readonly id: RailEventId
  readonly paymentId: PaymentId
  readonly occurredAt: Date
}

/**
 * Implemented by the simulators. A ticker calls it on a schedule to deliver the events whose time has come,
 * because a simulated rail has no clock of its own.
 */
export interface DeliversDue {
  deliverDue(): Promise<void>
}
