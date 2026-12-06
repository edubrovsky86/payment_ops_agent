import { describe, expect, it } from 'vitest'

import { auditRowSchema } from '../audit-api.types'
import { AuditDecision, FixAction } from '../../cases/case-enums.consts'

const AT = '2026-01-01T10:00:00.000Z'

describe('auditRowSchema', () => {
  describe('when the row is a case event', () => {
    it('parses with a null action', () => {
      const row = {
        id: 'a1',
        at: AT,
        caseId: 'case-1',
        paymentReference: 'PAY-1',
        actor: 'system',
        reference: null,
        event: 'case_opened',
        action: null,
        decision: AuditDecision.Allowed,
        reason: 'Case opened on route rules',
      }

      expect(auditRowSchema.parse(row)).toStrictEqual(row)
    })
  })

  describe('when the row is a gateway decision', () => {
    it('parses with its fix action', () => {
      const row = {
        id: 'a2',
        at: AT,
        caseId: 'case-1',
        paymentReference: 'PAY-1',
        actor: 'Rhea',
        reference: 'tx-1',
        event: 'approve',
        action: FixAction.ReturnToSender,
        decision: AuditDecision.Blocked,
        reason: 'Policy blocked it',
      }

      expect(auditRowSchema.parse(row)).toStrictEqual(row)
    })
  })

  describe('when the row has an unknown action', () => {
    it('is rejected', () => {
      const row = {
        id: 'a3',
        at: AT,
        caseId: null,
        paymentReference: null,
        actor: 'system',
        reference: null,
        event: 'x',
        action: 'refund',
        decision: 'allowed',
        reason: 'r',
      }

      expect(auditRowSchema.safeParse(row).success).toBe(false)
    })
  })
})
