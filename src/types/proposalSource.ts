/** Who created a proposal. */
export const ProposalSource = {
  Rules: 'rules',
  Agent: 'agent',
  Human: 'human',
} as const
export type ProposalSource = (typeof ProposalSource)[keyof typeof ProposalSource]
