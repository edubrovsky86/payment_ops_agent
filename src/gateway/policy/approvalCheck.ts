import type { BlockCode } from './blockCode'

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: 'approvalAllowed'
}

/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: 'approvalBlocked'
  readonly code: BlockCode
  readonly reason: string
}
