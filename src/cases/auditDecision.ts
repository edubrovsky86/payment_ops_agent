/** Outcome of a gateway check, as recorded in the audit log. */
export const AuditDecision = {
  Allowed: 'allowed',
  Blocked: 'blocked',
} as const
export type AuditDecision = (typeof AuditDecision)[keyof typeof AuditDecision]
