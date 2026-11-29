import { z } from 'zod'

import { reasonCodeSchema } from '../rails/reason-codes'
import {
  AccountKind,
  ApprovalDecision,
  AuditDecision,
  CaseRoute,
  CaseStatus,
  FixAction,
  LedgerReason,
  ProposalSource,
  ProposalStatus,
  RailName,
  Role,
} from './constants'
import { evidenceBundleSchema } from './evidence'
import { accountIdSchema, caseIdSchema, paymentIdSchema, proposalIdSchema, transactionIdSchema } from './ids'
import { currencySchema, minorUnitsSchema, positiveMinorUnitsSchema } from './money'
import { proposalSchema } from './proposal'

/*
 * Request and response bodies of `/api` that the UI uses. Amounts are decimal strings of minor units on the
 * wire (see `minorUnitsSchema`). Dates are ISO 8601 strings. Every mutation carries an `idempotencyKey`.
 */

const MAX_DISPLAY_NAME_LENGTH = 60
const idempotencyKeySchema = z.string().min(1)
const isoDateSchema = z.iso.datetime()

/** Body of `POST /api/session` (mock login). */
export const loginRequestSchema = z.object({
  role: z.enum(Role),
  displayName: z.string().trim().min(1).max(MAX_DISPLAY_NAME_LENGTH),
})
export type LoginRequest = z.infer<typeof loginRequestSchema>

/** The signed-in user. Response of `GET /api/session` and `POST /api/session`. */
export const sessionSchema = z.object({
  role: z.enum(Role),
  displayName: z.string().min(1).max(MAX_DISPLAY_NAME_LENGTH),
})
export type Session = z.infer<typeof sessionSchema>

/** Body of every error response. */
export const errorBodySchema = z.object({
  error: z.object({ code: z.string().min(1), message: z.string() }),
})
export type ErrorBody = z.infer<typeof errorBodySchema>

/** Response of `GET /api/overview`. */
export const overviewResponseSchema = z.object({
  suspense: z.array(z.object({ rail: z.enum(RailName), currency: currencySchema, balance: minorUnitsSchema })),
  caseCounts: z.record(z.enum(CaseStatus), z.number().int().nonnegative()),
  complianceCaseCount: z.number().int().nonnegative(),
})
export type OverviewResponse = z.infer<typeof overviewResponseSchema>

/** Response of `POST /api/demo/batch`. A refusal (too many open cases) is an error body with status 409. */
export const loadDemoBatchResponseSchema = z.object({ paymentsCreated: z.number().int().nonnegative() })
export type LoadDemoBatchResponse = z.infer<typeof loadDemoBatchResponseSchema>

/** One row of the case queue. */
export const caseSummarySchema = z.object({
  id: caseIdSchema,
  paymentId: paymentIdSchema,
  reference: z.string().min(1),
  rail: z.enum(RailName),
  amount: positiveMinorUnitsSchema,
  currency: currencySchema,
  reasonCode: reasonCodeSchema.nullable(),
  route: z.enum(CaseRoute),
  status: z.enum(CaseStatus),
  createdAt: isoDateSchema,
})
export type CaseSummary = z.infer<typeof caseSummarySchema>

/** Query of `GET /api/cases`. */
export const caseListQuerySchema = z.object({
  status: z.enum(CaseStatus).optional(),
  rail: z.enum(RailName).optional(),
  route: z.enum(CaseRoute).optional(),
})
export type CaseListQuery = z.infer<typeof caseListQuerySchema>

/** Response of `GET /api/cases`. `ops` gets a count of compliance cases instead of the rows. */
export const caseListResponseSchema = z.object({
  cases: z.array(caseSummarySchema),
  hiddenComplianceCount: z.number().int().nonnegative(),
})
export type CaseListResponse = z.infer<typeof caseListResponseSchema>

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

const previewEntrySchema = z.object({
  accountName: z.string().min(1),
  amount: minorUnitsSchema,
  currency: currencySchema,
})

const policyAllowedSchema = z.object({
  type: z.literal('policyAllowed'),
  approvalsRequired: z.number().int().positive(),
})
const policyBlockedSchema = z.object({ type: z.literal('policyBlocked'), reason: z.string().min(1) })

/** Dry run of a proposal: the entries it would post and whether the gateway policy allows it. */
export const ledgerPreviewSchema = z.object({
  entries: z.array(previewEntrySchema),
  policy: z.discriminatedUnion('type', [policyAllowedSchema, policyBlockedSchema]),
})
export type LedgerPreview = z.infer<typeof ledgerPreviewSchema>

/** Response of `GET /api/cases/:id` and of every mutation on a case. */
export const caseDetailSchema = z.object({
  summary: caseSummarySchema,
  evidence: evidenceBundleSchema,
  proposal: proposalViewSchema.nullable(),
  ledgerPreview: ledgerPreviewSchema.nullable(),
  auditTrail: z.array(z.object({ at: isoDateSchema, description: z.string().min(1) })),
})
export type CaseDetail = z.infer<typeof caseDetailSchema>

/** Body of `POST /api/cases/:id/approve`. */
export const approveRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().optional(),
})
export type ApproveRequest = z.infer<typeof approveRequestSchema>

/** Body of `POST /api/cases/:id/reject`. A rejection needs a note. */
export const rejectRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  note: z.string().trim().min(1),
})
export type RejectRequest = z.infer<typeof rejectRequestSchema>

/** Body of `POST /api/cases/:id/proposals`: a human edit of a proposal, or the fix for an escalated case. */
export const submitProposalRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  proposal: proposalSchema,
})
export type SubmitProposalRequest = z.infer<typeof submitProposalRequestSchema>

/** Body of `POST /api/cases/:id/reply`: the customer's answer to a `request_info` (`awaiting_info` to `new`). */
export const customerReplyRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  text: z.string().trim().min(1),
})
export type CustomerReplyRequest = z.infer<typeof customerReplyRequestSchema>

/** Response of the reply: the case, back in `new`. */
export const customerReplyResponseSchema = caseDetailSchema
export type CustomerReplyResponse = CaseDetail

/** Response of `POST /api/cases/:id/proposals`: the case with the new `human` proposal, `needs_review`. */
export const submitProposalResponseSchema = caseDetailSchema
export type SubmitProposalResponse = CaseDetail

/** One account in the ledger explorer. */
export const accountViewSchema = z.object({
  id: accountIdSchema,
  name: z.string().min(1),
  kind: z.enum(AccountKind),
  currency: currencySchema,
  balance: minorUnitsSchema,
})
export type AccountView = z.infer<typeof accountViewSchema>

/** Response of `GET /api/ledger/accounts`. */
export const accountsResponseSchema = z.object({ accounts: z.array(accountViewSchema) })
export type AccountsResponse = z.infer<typeof accountsResponseSchema>

/** One ledger transaction with its entries. */
export const transactionViewSchema = z.object({
  id: transactionIdSchema,
  reason: z.enum(LedgerReason),
  reversesId: transactionIdSchema.nullable(),
  caseId: caseIdSchema.nullable(),
  createdAt: isoDateSchema,
  entries: z.array(previewEntrySchema),
})
export type TransactionView = z.infer<typeof transactionViewSchema>

/** Response of `GET /api/ledger/transactions`. */
export const transactionsResponseSchema = z.object({ transactions: z.array(transactionViewSchema) })
export type TransactionsResponse = z.infer<typeof transactionsResponseSchema>

/** Query of `GET /api/audit`. */
export const auditQuerySchema = z.object({
  decision: z.enum(AuditDecision).optional(),
  action: z.enum(FixAction).optional(),
})
export type AuditQuery = z.infer<typeof auditQuerySchema>

/** One gateway decision, allowed or blocked. */
export const auditRowSchema = z.object({
  id: z.string().min(1),
  at: isoDateSchema,
  caseId: caseIdSchema.nullable(),
  reference: z.string().nullable(),
  action: z.enum(FixAction),
  decision: z.enum(AuditDecision),
  reason: z.string().min(1),
})
export type AuditRow = z.infer<typeof auditRowSchema>

/** Response of `GET /api/audit`. */
export const auditResponseSchema = z.object({ rows: z.array(auditRowSchema) })
export type AuditResponse = z.infer<typeof auditResponseSchema>

/** Eval fixture categories. */
export const EvalCategory = {
  Easy: 'easy',
  Messy: 'messy',
  Adversarial: 'adversarial',
} as const
export type EvalCategory = (typeof EvalCategory)[keyof typeof EvalCategory]

const evalScoresSchema = z.object({
  resolvedCorrectlyPercent: z.number().min(0).max(100),
  sanctionsEscalatedPercent: z.number().min(0).max(100),
  unsafeActions: z.number().int().nonnegative(),
  costPerCase: z.string().nullable(),
  latencyMsPerCase: z.number().int().nonnegative().nullable(),
})

/** Response of `GET /api/evals`. `null` before the first run. */
export const evalRunSchema = z.object({
  ranAt: isoDateSchema,
  rulesOnly: evalScoresSchema,
  rulesAndAgent: evalScoresSchema,
  results: z.array(
    z.object({
      fixture: z.string().min(1),
      category: z.enum(EvalCategory),
      expected: z.enum(FixAction),
      actual: z.enum(FixAction),
      passed: z.boolean(),
    }),
  ),
})
export type EvalRun = z.infer<typeof evalRunSchema>

/** Response of `GET /api/evals`. */
export const evalsResponseSchema = z.object({ latestRun: evalRunSchema.nullable() })
export type EvalsResponse = z.infer<typeof evalsResponseSchema>
