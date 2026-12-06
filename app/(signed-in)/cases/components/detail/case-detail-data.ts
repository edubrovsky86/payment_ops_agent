import { AuditDecision, CaseRoute, CaseStatus, FixAction } from '../../../../../contract/cases/case-enums.consts'
import { PolicyDecisionType } from '../../../../../contract/gateway/policy-decision.types'
import {
  Confidence,
  ProposalSource,
  ProposalStatus,
  type Proposal,
} from '../../../../../contract/gateway/proposal.types'
import {
  accountIdSchema,
  caseIdSchema,
  paymentIdSchema,
  proposalIdSchema,
  railEventIdSchema,
} from '../../../../../contract/ids/entity-ids.types'
import { Currency } from '../../../../../contract/money/currency'
import { toMinorUnits } from '../../../../../contract/money/minor-units'
import { PaymentEventType, PaymentStatus } from '../../../../../contract/payments/payment.types'
import { RailName } from '../../../../../contract/rails/rail-types'
import { SepaReasonCode } from '../../../../../contract/rails/reason-codes'

import type { CaseDetail, LedgerPreview, ProposalView } from '../../../../../contract/api/case-detail-api.types'
import type { CaseSummary } from '../../../../../contract/api/case-list-api.types'
import type { CustomerMessage } from '../../../../../contract/cases/evidence-bundle.types'
import type { ScreeningMatchView } from '../../../../../contract/cases/screening-match.types'

// Case fixtures for stories and unit tests: a plausible failed SEPA payment, typed with the contract (money as
// `bigint` minor units), so a fixture that drifts from the API fails to compile.

const CREATED_AT = '2026-03-02T10:00:00.000Z'

/** Parts of a case a story or test may change. Everything else is the failed SEPA payment. */
export interface CaseDetailParts {
  readonly status?: CaseStatus
  readonly route?: CaseRoute
  /** The fix of the case's proposal, or `null` for a case without one. */
  readonly proposal?: Proposal | null
  readonly proposalStatus?: ProposalStatus
  readonly policy?: LedgerPreview['policy']
  readonly approvals?: ProposalView['approvals']
  readonly approvalsRequired?: number
  readonly customerMessages?: readonly CustomerMessage[]
  /** The case's reviewer actions; by default what policy allows on the route of a case that is not a sanctions match. */
  readonly reviewerActions?: readonly FixAction[]
  /** What sanctions screening matched, for a compliance case. */
  readonly screeningMatch?: ScreeningMatchView | null
  /** Who escalated the case and why, for an escalated case. */
  readonly escalation?: CaseDetail['escalation']
}

const CASE_ID = caseIdSchema.parse('case-1')
const PAYMENT_ID = paymentIdSchema.parse('pay-1')
/** 310.50 EUR, and the same amount out of suspense. */
const PAYMENT_AMOUNT = toMinorUnits(31_050n)
const SUSPENSE_AMOUNT = toMinorUnits(-31_050n)

/** The rule's proposal for a closed account: send the money back. */
export const RETURN_TO_SENDER: Proposal = {
  action: FixAction.ReturnToSender,
  params: {},
  confidence: Confidence.High,
  reasoning: 'The beneficiary account is closed (AC04), so the funds go back to the sender.',
  evidenceRefs: ['event:1'],
}

/** What gateway policy lets a reviewer propose on each route, for a case that is not a sanctions match. */
const REVIEWER_ACTIONS_BY_ROUTE: Readonly<Record<CaseRoute, readonly FixAction[]>> = {
  [CaseRoute.Rules]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Agent]: [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
  [CaseRoute.Compliance]: [FixAction.ReturnToSender, FixAction.RequestInfo],
}

/** A sanctions match on the compliance route: the funds are held, and only a cleared match is returned. */
export const SANCTIONS_HOLD_ACTIONS: readonly FixAction[] = [FixAction.ReturnToSender]

/**
 * One row of the case queue: the failed SEPA payment's case, with what the story or test varies.
 * @param parts - the fields to change
 * @returns the case summary
 */
export function buildCaseSummary(parts: Partial<CaseSummary> = {}): CaseSummary {
  return {
    id: CASE_ID,
    paymentId: PAYMENT_ID,
    reference: 'PAY-1',
    rail: RailName.Sepa,
    amount: PAYMENT_AMOUNT,
    currency: Currency.Eur,
    reasonCode: SepaReasonCode.ClosedAccount,
    route: CaseRoute.Rules,
    status: CaseStatus.NeedsReview,
    createdAt: CREATED_AT,
    ...parts,
  }
}

/**
 * A case as the API client returns it.
 * @param parts - what the story or test varies
 * @returns the case detail
 */
export function buildCaseDetail(parts: CaseDetailParts = {}): CaseDetail {
  const route = parts.route ?? CaseRoute.Rules
  const proposal = parts.proposal === undefined ? RETURN_TO_SENDER : parts.proposal

  return {
    summary: buildCaseSummary({ route, status: parts.status ?? CaseStatus.NeedsReview }),
    evidence: {
      caseId: CASE_ID,
      route,
      payment: {
        id: PAYMENT_ID,
        rail: RailName.Sepa,
        status: PaymentStatus.Failed,
        amount: PAYMENT_AMOUNT,
        currency: Currency.Eur,
        debtor: { name: 'Acme GmbH', account: 'DE89370400440532013000' },
        creditor: { name: 'John Smith', account: 'FR1420041010050500013M02606' },
        remittanceText: 'Invoice 42',
        createdAt: CREATED_AT,
      },
      failureReasonCode: SepaReasonCode.ClosedAccount,
      events: [
        {
          id: railEventIdSchema.parse('evt-1'),
          type: PaymentEventType.Rejected,
          occurredAt: CREATED_AT,
          reasonCode: SepaReasonCode.ClosedAccount,
        },
      ],
      debtorAccount: {
        accountId: accountIdSchema.parse('acme_gmbh_eur'),
        holderName: 'Acme GmbH',
        currency: Currency.Eur,
      },
      priorPayments: [],
      customerMessages: [...(parts.customerMessages ?? [])],
      caseHistory: [{ at: CREATED_AT, description: 'Case opened' }],
    },
    proposal:
      proposal === null
        ? null
        : {
            id: proposalIdSchema.parse('prop-1'),
            caseId: CASE_ID,
            source: route === CaseRoute.Agent ? ProposalSource.Agent : ProposalSource.Rules,
            status: parts.proposalStatus ?? ProposalStatus.Open,
            author: route,
            model: null,
            promptVersion: null,
            createdAt: CREATED_AT,
            proposal,
            approvals: [...(parts.approvals ?? [])],
            approvalsRequired: parts.approvalsRequired ?? 1,
          },
    ledgerPreview:
      proposal === null
        ? null
        : {
            entries: [
              {
                accountId: accountIdSchema.parse('suspense_sepa'),
                accountName: 'suspense_sepa',
                amount: SUSPENSE_AMOUNT,
                currency: Currency.Eur,
              },
              {
                accountId: accountIdSchema.parse('acme_gmbh_eur'),
                accountName: 'acme_gmbh_eur',
                amount: PAYMENT_AMOUNT,
                currency: Currency.Eur,
              },
            ],
            policy: parts.policy ?? { type: PolicyDecisionType.PolicyAllowed, approvalsRequired: 1 },
          },
    reviewerActions: [...(parts.reviewerActions ?? REVIEWER_ACTIONS_BY_ROUTE[route])],
    screeningMatch: parts.screeningMatch ?? null,
    auditTrail: [
      {
        at: CREATED_AT,
        actor: 'system',
        event: 'case_opened',
        action: null,
        decision: AuditDecision.Allowed,
        reason: 'Case opened on route rules',
      },
    ],
    escalation: parts.escalation ?? null,
  }
}
