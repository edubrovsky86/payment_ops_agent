import { describe, expect, it } from 'vitest'

import { evaluateApproval, previousDecision } from '../approvalPolicy'
import { BlockCode } from '../../../../contract/gateway/policyDecision.types'
import { CaseRoute, FixAction } from '../../../../contract/cases/case.enums'
import { ApprovalDecision, ProposalSource } from '../../../../contract/gateway/proposal.types'
import { Role } from '../../../../contract/auth/session.types'

import type { SystemActor, UserActor } from '../policyActor'

const RULES: SystemActor = { type: 'systemActor', source: ProposalSource.Rules }
const AGENT: SystemActor = { type: 'systemActor', source: ProposalSource.Agent }
const ANA_OPS: UserActor = { type: 'userActor', name: 'Ana', role: Role.Ops }
const BEN_OPS: UserActor = { type: 'userActor', name: 'Ben', role: Role.Ops }
const CY_COMPLIANCE: UserActor = { type: 'userActor', name: 'Cy', role: Role.Compliance }

describe('evaluateApproval', () => {
  const base = { action: FixAction.ReturnToSender, route: CaseRoute.Rules, proposer: RULES, approver: ANA_OPS }

  it('allows another reviewer to approve a system proposal', () => {
    expect(evaluateApproval(base)).toStrictEqual({ type: 'approvalAllowed' })
  })

  it('blocks the author of a human proposal, and allows a different reviewer', () => {
    expect(evaluateApproval({ ...base, proposer: ANA_OPS })).toStrictEqual({
      type: 'approvalBlocked',
      code: BlockCode.AuthorCannotApprove,
      reason: 'The author of a proposal cannot approve it',
    })

    expect(evaluateApproval({ ...base, proposer: ANA_OPS, approver: BEN_OPS })).toStrictEqual({
      type: 'approvalAllowed',
    })
  })

  it('allows only the compliance role to approve on the compliance route', () => {
    const compliance = { ...base, route: CaseRoute.Compliance, proposer: CY_COMPLIANCE }

    expect(evaluateApproval({ ...compliance, approver: ANA_OPS })).toMatchObject({
      type: 'approvalBlocked',
      code: BlockCode.RoleNotPermitted,
    })

    expect(evaluateApproval({ ...compliance, approver: { ...CY_COMPLIANCE, name: 'Dee' } })).toStrictEqual({
      type: 'approvalAllowed',
    })
  })

  it('matches author names ignoring whitespace and case', () => {
    for (const approverName of ['Ana ', 'ana', ' ANA']) {
      expect(
        evaluateApproval({ ...base, proposer: ANA_OPS, approver: { ...ANA_OPS, name: approverName } }),
      ).toMatchObject({
        type: 'approvalBlocked',
        code: BlockCode.AuthorCannotApprove,
      })
    }
  })

  it('applies the compliance role rule to request_info', () => {
    const request = { ...base, action: FixAction.RequestInfo, route: CaseRoute.Compliance, proposer: CY_COMPLIANCE }

    expect(evaluateApproval({ ...request, approver: BEN_OPS })).toMatchObject({ code: BlockCode.RoleNotPermitted })

    expect(evaluateApproval({ ...request, approver: { ...CY_COMPLIANCE, name: 'Dee' } })).toStrictEqual({
      type: 'approvalAllowed',
    })
  })

  it('has nothing to approve for an escalation', () => {
    expect(evaluateApproval({ ...base, action: FixAction.Escalate, proposer: AGENT })).toMatchObject({
      type: 'approvalBlocked',
      code: BlockCode.NoApprovalNeeded,
    })
  })
})

describe('previousDecision', () => {
  it('finds the reviewer decision by name, ignoring case and spaces', () => {
    const decisions = [{ reviewer: 'Ben', decision: ApprovalDecision.Approve }]

    expect([previousDecision(decisions, ' ben'), previousDecision(decisions, 'Cy')]).toStrictEqual([
      ApprovalDecision.Approve,
      undefined,
    ])
  })
})
