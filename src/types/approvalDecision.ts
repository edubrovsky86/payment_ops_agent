/** A reviewer's decision on a proposal. */
export const ApprovalDecision = {
  Approve: 'approve',
  Reject: 'reject',
} as const
export type ApprovalDecision = (typeof ApprovalDecision)[keyof typeof ApprovalDecision]
