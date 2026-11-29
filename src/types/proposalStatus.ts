/** Proposal lifecycle. At most one proposal per case is `open`. */
export const ProposalStatus = {
  Open: 'open',
  Approved: 'approved',
  Rejected: 'rejected',
  Superseded: 'superseded',
} as const
export type ProposalStatus = (typeof ProposalStatus)[keyof typeof ProposalStatus]
