import type { PaymentId, RailEventId } from '../../contract/ids/entity-ids.types'
import type { ReasonCode } from '../../contract/rails/reason-codes'

/** A message from the rail about a payment. */
export type RailEvent = RailAccepted | RailSettled | RailRejected | RailReturned

/** Tags of `RailEvent`. */
export const RailEventType = {
  RailAccepted: 'railAccepted',
  RailSettled: 'railSettled',
  RailRejected: 'railRejected',
  RailReturned: 'railReturned',
} as const

/** The rail accepted the payment. */
export interface RailAccepted extends RailEventBase {
  readonly type: typeof RailEventType.RailAccepted
}

/** The rail confirmed the payment (SEPA settlement message, or stablecoin finality). */
export interface RailSettled extends RailEventBase {
  readonly type: typeof RailEventType.RailSettled
}

/** The rail rejected the payment after accepting it. */
export interface RailRejected extends RailEventBase {
  readonly type: typeof RailEventType.RailRejected
  readonly reasonCode: ReasonCode
}

/** SEPA only: a settled payment came back from the beneficiary bank. */
export interface RailReturned extends RailEventBase {
  readonly type: typeof RailEventType.RailReturned
  readonly reasonCode: ReasonCode
}

/** Fields every rail event has. */
export interface RailEventBase {
  readonly id: RailEventId
  readonly paymentId: PaymentId
  readonly occurredAt: Date
}
