import { z } from 'zod'

import { FixAction } from '../cases/case-enums.consts'

/** Longest reasoning text accepted from a rule, the agent or a reviewer. */
const MAX_REASONING_LENGTH = 2_000
/** Longest message to a customer in a `request_info` proposal. */
const MAX_MESSAGE_LENGTH = 1_000

/** How sure the rule or the agent is of its proposal. */
export const Confidence = {
  Low: 'low',
  Medium: 'medium',
  High: 'high',
} as const
export type Confidence = (typeof Confidence)[keyof typeof Confidence]

const common = {
  confidence: z.enum(Confidence),
  reasoning: z.string().min(1).max(MAX_REASONING_LENGTH),
  evidenceRefs: z.array(z.string().min(1)),
}

/** Who created a proposal. */
export const ProposalSource = {
  Rules: 'rules',
  Agent: 'agent',
  Human: 'human',
} as const

export type ProposalSource = (typeof ProposalSource)[keyof typeof ProposalSource]

/** Proposal lifecycle. At most one proposal per case is `open`. */
export const ProposalStatus = {
  Open: 'open',
  Approved: 'approved',
  Rejected: 'rejected',
  Superseded: 'superseded',
} as const

export type ProposalStatus = (typeof ProposalStatus)[keyof typeof ProposalStatus]

/** A reviewer's decision on a proposal. */
export const ApprovalDecision = {
  Approve: 'approve',
  Reject: 'reject',
} as const

export type ApprovalDecision = (typeof ApprovalDecision)[keyof typeof ApprovalDecision]

const returnToSenderSchema = z.object({
  ...common,
  action: z.literal(FixAction.ReturnToSender),
  params: z.object({}).strict(),
})

const resendCorrectedSchema = z.object({
  ...common,
  action: z.literal(FixAction.ResendCorrected),
  params: z
    .object({
      creditorName: z.string().min(1).optional(),
      creditorAccount: z.string().min(1).optional(),
      network: z.string().min(1).optional(),
    })
    .strict()
    .refine((params) => Object.keys(params).length > 0, 'A resend must correct at least one detail'),
})

const requestInfoSchema = z.object({
  ...common,
  action: z.literal(FixAction.RequestInfo),
  params: z.object({ message: z.string().min(1).max(MAX_MESSAGE_LENGTH) }).strict(),
})

const escalateSchema = z.object({
  ...common,
  action: z.literal(FixAction.Escalate),
  params: z.object({ reason: z.string().min(1).max(MAX_MESSAGE_LENGTH) }).strict(),
})

/**
 * A proposed fix, as produced by a rule, the agent or a human: action, parameters, confidence, reasoning and
 * evidence references. Parameters may hold tokens instead of real values (see src/pseudonym/README.md).
 */
export const proposalSchema = z.discriminatedUnion('action', [
  returnToSenderSchema,
  resendCorrectedSchema,
  requestInfoSchema,
  escalateSchema,
])
export type Proposal = z.infer<typeof proposalSchema>
