import type { PaymentId, RailEventId } from '../../contract/ids/entityIds'
import type { ReasonCode } from '../../contract/rails/reasonCodes'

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
