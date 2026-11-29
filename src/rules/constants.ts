/** A retry by the customer usually comes the same day or the next, so two days covers it without hiding real repeat payments. */
export const DUPLICATE_WINDOW_DAYS = 2

export const MS_PER_DAY = 86_400_000

/** Why the rules engine handed a case on. Shown in the case history. */
export const RouteReason = {
  NoReasonCode: 'The payment has no failure reason code',
  ScreeningMatch: 'Sanctions screening matched a party of the payment',
  ComplianceReasonCode: 'The reason code needs a compliance decision',
  AlreadyCompliance: 'The case is already on the compliance route',
  NoRuleForReasonCode: 'No rule covers this reason code',
  DuplicateNotConfirmed: 'No settled payment with the same details within the duplicate window',
} as const
export type RouteReason = (typeof RouteReason)[keyof typeof RouteReason]
