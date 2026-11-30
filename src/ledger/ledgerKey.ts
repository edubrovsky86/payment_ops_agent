import type { PaymentId, ProposalId, TransactionId } from '../../contract/ids/entityIds'

/** Builds the idempotency keys of docs/domain.md, so every module derives them the same way. */
export const LedgerKey = {
  hold: (paymentId: PaymentId): string => `payment:${paymentId}:hold`,
  release: (paymentId: PaymentId): string => `payment:${paymentId}:release`,
  settle: (paymentId: PaymentId): string => `payment:${paymentId}:settle`,
  fail: (paymentId: PaymentId): string => `payment:${paymentId}:fail`,
  return: (paymentId: PaymentId): string => `payment:${paymentId}:return`,
  proposalPost: (proposalId: ProposalId): string => `proposal:${proposalId}:post`,
  reversal: (transactionId: TransactionId): string => `reversal:${transactionId}`,
} as const
