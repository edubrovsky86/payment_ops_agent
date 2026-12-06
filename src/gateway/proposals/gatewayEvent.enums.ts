/** The `event` values the gateway writes to the audit log. Stored values never change. */
export const GatewayEvent = {
  ProposalSubmitted: 'proposal_submitted',
  ProposalBlocked: 'proposal_blocked',
  CaseEscalatedByProposal: 'case_escalated_by_proposal',
  ApprovalRecorded: 'approval_recorded',
  ApprovalBlocked: 'approval_blocked',
  ProposalExecuted: 'proposal_executed',
  ProposalRejected: 'proposal_rejected',
} as const

export type GatewayEvent = (typeof GatewayEvent)[keyof typeof GatewayEvent]
