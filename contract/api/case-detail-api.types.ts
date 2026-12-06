import { z } from 'zod'

import { isoDateSchema } from './api-fields.types'
import { ApprovalDecision, proposalSchema, ProposalSource, ProposalStatus } from '../gateway/proposal.types'
import { caseSummarySchema } from './case-list-api.types'
import { accountIdSchema, caseIdSchema, proposalIdSchema } from '../ids/entity-ids.types'
import { evidenceBundleSchema } from '../cases/evidence-bundle.types'
import { previewEntrySchema } from './ledger-api.types'
import { PolicyDecisionType } from '../gateway/policy-decision.types'
import { FixAction } from '../cases/case-enums.consts'
import { auditRowSchema } from './audit-api.types'
import { screeningMatchViewSchema } from '../cases/screening-match.types'

/** Tags of `EscalationKind`: how a case came to be escalated. A rejection escalates it as a side effect. */
export const EscalationKind = { Escalated: 'escalated', Rejected: 'rejected' } as const

export type EscalationKind = (typeof EscalationKind)[keyof typeof EscalationKind]

const approvalSchema = z.object({
  reviewer: z.string().min(1),
  decision: z.enum(ApprovalDecision),
  note: z.string().nullable(),
  at: isoDateSchema,
})

/** A stored proposal: the fix itself plus where it came from and how far its approvals are. */
export const proposalViewSchema = z.object({
  id: proposalIdSchema,
  caseId: caseIdSchema,
  source: z.enum(ProposalSource),
  status: z.enum(ProposalStatus),
  author: z.string().min(1),
  model: z.string().nullable(),
  promptVersion: z.string().nullable(),
  createdAt: isoDateSchema,
  proposal: proposalSchema,
  approvals: z.array(approvalSchema),
  approvalsRequired: z.number().int().nonnegative(),
})
export type ProposalView = z.infer<typeof proposalViewSchema>

const policyAllowedSchema = z.object({
  type: z.literal(PolicyDecisionType.PolicyAllowed),
  approvalsRequired: z.number().int().positive(),
})
const policyBlockedSchema = z.object({ type: z.literal(PolicyDecisionType.PolicyBlocked), reason: z.string().min(1) })

/** Dry run of a proposal: the entries it would post and whether the gateway policy allows it. */
export const ledgerPreviewSchema = z.object({
  /** Each entry also carries its account's id, so the case page can name the customer's account. */
  entries: z.array(previewEntrySchema.extend({ accountId: accountIdSchema })),
  policy: z.discriminatedUnion('type', [policyAllowedSchema, policyBlockedSchema]),
})
export type LedgerPreview = z.infer<typeof ledgerPreviewSchema>

/** One audit entry of a case: the fields of an `/api/audit` row that a case page shows. */
const caseAuditEntrySchema = auditRowSchema.pick({
  at: true,
  actor: true,
  event: true,
  action: true,
  decision: true,
  reason: true,
})

/** Response of `GET /api/cases/:id` and of every mutation on a case. */
export const caseDetailSchema = z.object({
  summary: caseSummarySchema,
  evidence: evidenceBundleSchema,
  proposal: proposalViewSchema.nullable(),
  ledgerPreview: ledgerPreviewSchema.nullable(),
  /** The fixes a reviewer may propose on this case, as gateway policy decides them (route, sanctions hold). */
  reviewerActions: z.array(z.enum(FixAction)),
  /**
   * On a compliance case, what sanctions screening matches on the payment's parties, screened again when the case is
   * read (the list is fixed, so this is what routed it). Null when nothing matches, for example a case held because a
   * proposed resend matched (`evidence.sanctionsHold`).
   */
  screeningMatch: screeningMatchViewSchema.nullable(),
  /** What happened on the case, oldest first, as the audit log records it. */
  auditTrail: z.array(caseAuditEntrySchema),
  /**
   * For an escalated case, the latest escalation: who did it (the agent, a processor, the gateway, a reviewer who
   * rejected the fix) and why.
   */
  escalation: z
    .object({
      at: isoDateSchema,
      actor: z.string().min(1),
      reason: z.string().min(1),
      kind: z.enum(EscalationKind),
    })
    .nullable(),
})
export type CaseDetail = z.infer<typeof caseDetailSchema>
