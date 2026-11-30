import {
  AccountKind,
  AuditDecision,
  CaseRoute,
  CaseStatus,
  Confidence,
  FixAction,
  LedgerReason,
  RailName,
  Role,
} from '../../src/types'

/** Display text of each value the UI shows. Records keyed by the enum-like objects stay exhaustive. */
export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  [CaseStatus.New]: 'New',
  [CaseStatus.Processing]: 'Processing',
  [CaseStatus.NeedsReview]: 'Needs review',
  [CaseStatus.AwaitingInfo]: 'Awaiting info',
  [CaseStatus.Escalated]: 'Escalated',
  [CaseStatus.Closed]: 'Closed',
}

export const RAIL_LABEL: Record<RailName, string> = {
  [RailName.Sepa]: 'SEPA',
  [RailName.Stablecoin]: 'USDC',
}

export const ROUTE_LABEL: Record<CaseRoute, string> = {
  [CaseRoute.Rules]: 'Rules',
  [CaseRoute.Agent]: 'Agent',
  [CaseRoute.Compliance]: 'Compliance',
}

export const ROLE_LABEL: Record<Role, string> = {
  [Role.Ops]: 'Ops',
  [Role.Compliance]: 'Compliance',
}

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  [Confidence.Low]: 'Low',
  [Confidence.Medium]: 'Medium',
  [Confidence.High]: 'High',
}

export const FIX_ACTION_LABEL: Record<FixAction, string> = {
  [FixAction.ReturnToSender]: 'Return to sender',
  [FixAction.ResendCorrected]: 'Resend with corrections',
  [FixAction.RequestInfo]: 'Request information',
  [FixAction.Escalate]: 'Escalate',
}

export const LEDGER_REASON_LABEL: Record<LedgerReason, string> = {
  [LedgerReason.PaymentHold]: 'Payment hold',
  [LedgerReason.PaymentRelease]: 'Payment release',
  [LedgerReason.PaymentSettle]: 'Payment settled',
  [LedgerReason.PaymentFail]: 'Payment failed',
  [LedgerReason.PaymentReturn]: 'Payment returned',
  [LedgerReason.FixReturnToSender]: 'Fix: return to sender',
  [LedgerReason.FixResendCorrected]: 'Fix: resend corrected',
  [LedgerReason.Reversal]: 'Reversal',
  [LedgerReason.Funding]: 'Funding (opening balance)',
}

export const AUDIT_DECISION_LABEL: Record<AuditDecision, string> = {
  [AuditDecision.Allowed]: 'Allowed',
  [AuditDecision.Blocked]: 'Blocked',
}

export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  [AccountKind.Customer]: 'Customer',
  [AccountKind.System]: 'System',
}

/**
 * Turns a camelCase key into a label.
 * @param key - for example `creditorName`
 * @returns for example `Creditor name`
 */
export function humanizeKey(key: string): string {
  const spaced = key.replace(/([A-Z])/g, ' $1').toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
