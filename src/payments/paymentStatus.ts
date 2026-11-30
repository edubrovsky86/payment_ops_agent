/** Payment lifecycle states (docs/domain.md). */
export const PaymentStatus = {
  Created: 'created',
  Rejected: 'rejected',
  Submitted: 'submitted',
  Settled: 'settled',
  Failed: 'failed',
  Returned: 'returned',
  Resolved: 'resolved',
} as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]
