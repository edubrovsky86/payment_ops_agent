import type { BlockCode } from '../../../contract/gateway/blockCode'

/** Outcome of checking an approval. */
export type ApprovalCheck = ApprovalAllowed | ApprovalBlocked

export const ApprovalAllowed = 'approvalAllowed'
/** The reviewer may approve. */
export interface ApprovalAllowed {
  readonly type: typeof ApprovalAllowed
}

export const ApprovalBlocked = 'approvalBlocked'
/** The reviewer may not approve. */
export interface ApprovalBlocked {
  readonly type: typeof ApprovalBlocked
  readonly code: BlockCode
  readonly reason: string
}
