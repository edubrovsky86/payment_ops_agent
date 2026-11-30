import { PaymentEventType } from '../types'

/** The payment events that record a failure and carry its reason code. */
export const FAILURE_EVENT_TYPES: readonly PaymentEventType[] = [
  PaymentEventType.Failed,
  PaymentEventType.Rejected,
  PaymentEventType.Returned,
]
