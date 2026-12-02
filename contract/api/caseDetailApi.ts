import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { ApprovalDecision, proposalSchema, ProposalSource, ProposalStatus } from '../gateway/proposal'
import { caseSummarySchema } from './caseListApi'
import { accountIdSchema, caseIdSchema, proposalIdSchema } from '../ids/entityIds'
import { evidenceBundleSchema } from '../cases/evidenceBundle'
import { previewEntrySchema } from './ledgerApi'
import { PolicyDecisionType } from '../gateway/policyDecision'
import { FixAction } from '../cases/caseEnums'
import { screeningMatchViewSchema } from '../cases/screeningMatch'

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
  auditTrail: z.array(z.object({ at: isoDateSchema, description: z.string().min(1) })),
})
export type CaseDetail = z.infer<typeof caseDetailSchema>
