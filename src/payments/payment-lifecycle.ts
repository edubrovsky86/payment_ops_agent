import { PaymentEventType, PaymentStatus } from '../../contract/payments/payment.types'
import { RailName } from '../../contract/rails/rail-types'
import { InvalidPaymentTransitionError } from './payment.errors'
import { assertNever } from '../../contract/errors/assert-never'

/** What can happen to a payment. */
export const PaymentTrigger = {
  Submit: 'submit',
  Refuse: 'refuse',
  Settle: 'settle',
  Fail: 'fail',
  Return: 'return',
  Resolve: 'resolve',
} as const
export type PaymentTrigger = (typeof PaymentTrigger)[keyof typeof PaymentTrigger]

/** The payment events that record a failure and carry its reason code. */
export const FAILURE_EVENT_TYPES: readonly PaymentEventType[] = [
  PaymentEventType.Failed,
  PaymentEventType.Rejected,
  PaymentEventType.Returned,
]

function transition(current: PaymentStatus, trigger: PaymentTrigger): PaymentStatus | undefined {
  switch (trigger) {
    case PaymentTrigger.Submit:
      return current === PaymentStatus.Created ? PaymentStatus.Submitted : undefined
    case PaymentTrigger.Refuse:
      return current === PaymentStatus.Created ? PaymentStatus.Rejected : undefined
    case PaymentTrigger.Settle:
      return current === PaymentStatus.Submitted ? PaymentStatus.Settled : undefined
    case PaymentTrigger.Fail:
      return current === PaymentStatus.Submitted ? PaymentStatus.Failed : undefined
    case PaymentTrigger.Return:
      return current === PaymentStatus.Settled ? PaymentStatus.Returned : undefined
    case PaymentTrigger.Resolve:
      return current === PaymentStatus.Failed || current === PaymentStatus.Returned ? PaymentStatus.Resolved : undefined
    default:
      return assertNever(trigger)
  }
}

/**
 * The payment lifecycle of src/payments/README.md as a pure function. `created` becomes `submitted` or `rejected`,
 * `submitted` becomes `settled` or `failed`, `settled` becomes `returned` (SEPA only), and `failed` or
 * `returned` become `resolved`.
 * @param current - the payment's status
 * @param trigger - what happened
 * @param rail - the payment's rail, because only SEPA payments can be returned
 * @returns the new status
 * @throws InvalidPaymentTransitionError when the lifecycle does not allow the step
 */
export function nextStatus(current: PaymentStatus, trigger: PaymentTrigger, rail: RailName): PaymentStatus {
  const next = transition(current, trigger)

  if (next === undefined || (trigger === PaymentTrigger.Return && rail !== RailName.Sepa)) {
    throw new InvalidPaymentTransitionError(current, trigger)
  }

  return next
}
