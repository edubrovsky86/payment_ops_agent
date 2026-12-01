import type { BlockCode } from '../../../contract/gateway/policyDecision'

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

/** Tags of `ApprovalCheck`. */
export const ApprovalCheckType = {
  ApprovalAllowed: 'approvalAllowed',
  ApprovalBlocked: 'approvalBlocked',
} as const

/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: typeof ApprovalCheckType.ApprovalAllowed
}

/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: typeof ApprovalCheckType.ApprovalBlocked
  readonly code: BlockCode
  readonly reason: string
}
