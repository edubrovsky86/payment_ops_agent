import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

import { DUAL_APPROVAL_AMOUNT } from '../policy/proposal-policy/allow'
import { MAX_RESEND_AMOUNT, MAX_RETURN_AMOUNT } from '../policy/proposal-policy/check-amount-limit'
import { approvalNeedsNote, evaluateProposal, reviewerActions } from '../policy/proposal-policy/proposal-policy'
import { evaluateApproval, previousDecision } from '../policy/approval-policy'
import { isSanctionsHold } from '../policy/sanctions-hold'
import { ApprovalsRequired, BlockCode } from '../../../contract/gateway/policy-decision.types'
import { CaseRoute, FixAction } from '../../../contract/cases/case-enums.consts'
import { ApprovalDecision, Confidence, ProposalSource, proposalSchema } from '../../../contract/gateway/proposal.types'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { Role } from '../../../contract/auth/session.types'
import { evidenceBundleSchema } from '../../../contract/cases/evidence-bundle.types'
import { CURRENCY_SCALE, Currency } from '../../../contract/money/currency'

import type { PolicyActor, SystemActor, UserActor } from '../policy/policy-actor'
import type { EvidenceBundle } from '../../../contract/cases/evidence-bundle.types'
import type { Proposal } from '../../../contract/gateway/proposal.types'

const AT = '2026-01-01T10:00:00.000Z'
const IBAN = 'FR1420041010050500013M02606'
const OTHER_IBAN = 'DE89370400440532013000'

const RULES: SystemActor = { type: 'systemActor', source: ProposalSource.Rules }
const AGENT: SystemActor = { type: 'systemActor', source: ProposalSource.Agent }
const ANA_OPS: UserActor = { type: 'userActor', name: 'Ana', role: Role.Ops }
const BEN_OPS: UserActor = { type: 'userActor', name: 'Ben', role: Role.Ops }
const CY_COMPLIANCE: UserActor = { type: 'userActor', name: 'Cy', role: Role.Compliance }

interface EvidenceOptions {
  readonly route?: CaseRoute
  readonly amount?: bigint
  readonly currency?: Currency
  readonly prior?: readonly unknown[]
}

function major(amount: bigint, currency: Currency): bigint {
  return amount * 10n ** BigInt(CURRENCY_SCALE[currency])
}

function payment(
  overrides: {
    amount?: bigint | undefined
    currency?: Currency | undefined
    status?: string
    account?: string
    debtor?: string
  } = {},
): unknown {
  return {
    id: 'p1',
    rail: RailName.Sepa,
    status: overrides.status ?? PaymentStatus.Failed,
    amount: String(overrides.amount ?? 1_000n),
    currency: overrides.currency ?? Currency.Eur,
    debtor: { name: 'Ada Lovelace', account: overrides.debtor ?? OTHER_IBAN },
    creditor: { name: 'Bob Smith', account: overrides.account ?? IBAN },
    remittanceText: 'Invoice 42',
    createdAt: AT,
  }
}

function evidence(options: EvidenceOptions = {}): EvidenceBundle {
  return evidenceBundleSchema.parse({
    caseId: 'c1',
    route: options.route ?? CaseRoute.Agent,
    payment: payment({ amount: options.amount, currency: options.currency }),
    events: [],
    debtorAccount: { accountId: 'a1', holderName: 'Ada Lovelace', currency: options.currency ?? Currency.Eur },
    priorPayments: options.prior ?? [],
    customerMessages: [],
    caseHistory: [],
  })
}

function proposal(action: FixAction, params: unknown = {}): Proposal {
  return proposalSchema.parse({
    action,
    params,
    confidence: Confidence.High,
    reasoning: 'because',
    evidenceRefs: [],
  })
}

function settledTo(account: string, currency: Currency = Currency.Eur): unknown {
  return payment({ status: PaymentStatus.Settled, account, currency })
}

function decide(p: Proposal, e: EvidenceBundle, proposer: PolicyActor = ANA_OPS): ReturnType<typeof evaluateProposal> {
  return evaluateProposal({ proposal: p, evidence: e, proposer })
}

describe('evaluateProposal', () => {
  describe('allowed actions per route', () => {
    const resend = { creditorName: 'Bob Smith' }

    const cases: ReadonlyArray<[CaseRoute, FixAction, PolicyActor, boolean]> = [
      [CaseRoute.Rules, FixAction.ReturnToSender, RULES, true],
      [CaseRoute.Rules, FixAction.ResendCorrected, RULES, true],
      [CaseRoute.Rules, FixAction.RequestInfo, RULES, true],
      [CaseRoute.Rules, FixAction.Escalate, AGENT, false],
      [CaseRoute.Agent, FixAction.ReturnToSender, AGENT, true],
      [CaseRoute.Agent, FixAction.ResendCorrected, AGENT, true],
      [CaseRoute.Agent, FixAction.RequestInfo, AGENT, true],
      [CaseRoute.Agent, FixAction.Escalate, AGENT, true],
      [CaseRoute.Compliance, FixAction.ReturnToSender, CY_COMPLIANCE, true],
      [CaseRoute.Compliance, FixAction.RequestInfo, CY_COMPLIANCE, true],
      [CaseRoute.Compliance, FixAction.ResendCorrected, CY_COMPLIANCE, false],
      [CaseRoute.Compliance, FixAction.Escalate, CY_COMPLIANCE, false],
    ]

    it.each(cases)('route %s, action %s, by %j gives allowed=%s', (route, action, proposer, isAllowed) => {
      const params =
        action === FixAction.ResendCorrected
          ? resend
          : action === FixAction.RequestInfo
            ? { message: 'hi' }
            : action === FixAction.Escalate
              ? { reason: 'why' }
              : {}

      const decision = decide(proposal(action, params), evidence({ route, prior: [settledTo(IBAN)] }), proposer)

      expect(decision.type === 'policyAllowed').toBe(isAllowed)
    })

    it('blocks with the route code', () => {
      const decision = decide(
        proposal(FixAction.ResendCorrected, { creditorName: 'X' }),
        evidence({ route: CaseRoute.Compliance }),
        CY_COMPLIANCE,
      )

      expect(decision).toStrictEqual({
        type: 'policyBlocked',
        code: BlockCode.ActionNotAllowedOnRoute,
        reason: 'resend_corrected is not allowed on route compliance',
      })
    })
  })

  describe('actor rules', () => {
    it('blocks escalate by anyone but the agent', () => {
      const p = proposal(FixAction.Escalate, { reason: 'unclear' })
      const e = evidence({ route: CaseRoute.Agent })

      expect(decide(p, e, AGENT)).toStrictEqual({
        type: 'policyAllowed',
        approvalsRequired: ApprovalsRequired.None,
        reason: 'An escalation needs no approval',
      })

      for (const proposer of [RULES, ANA_OPS, CY_COMPLIANCE]) {
        expect(decide(p, e, proposer)).toMatchObject({ type: 'policyBlocked', code: BlockCode.EscalateAgentOnly })
      }
    })

    it('lets only the compliance role handle compliance cases', () => {
      const p = proposal(FixAction.RequestInfo, { message: 'Source of funds, please' })
      const e = evidence({ route: CaseRoute.Compliance })

      expect(decide(p, e, CY_COMPLIANCE).type).toBe('policyAllowed')
      expect(decide(p, e, ANA_OPS)).toMatchObject({ type: 'policyBlocked', code: BlockCode.RoleNotPermitted })

      for (const proposer of [RULES, AGENT]) {
        expect(decide(p, e, proposer)).toMatchObject({ type: 'policyBlocked', code: BlockCode.ProposerNotForRoute })
      }
    })

    it('lets rules work route rules only and the agent route agent only', () => {
      const p = proposal(FixAction.RequestInfo, { message: 'hi' })
      const blockedForRoute = { type: 'policyBlocked', code: BlockCode.ProposerNotForRoute }

      expect(decide(p, evidence({ route: CaseRoute.Rules }), RULES).type).toBe('policyAllowed')
      expect(decide(p, evidence({ route: CaseRoute.Agent }), AGENT).type).toBe('policyAllowed')
      expect(decide(p, evidence({ route: CaseRoute.Agent }), RULES)).toMatchObject(blockedForRoute)
      expect(decide(p, evidence({ route: CaseRoute.Rules }), AGENT)).toMatchObject(blockedForRoute)
    })

    it('lets ops and compliance users propose on other routes', () => {
      const p = proposal(FixAction.RequestInfo, { message: 'IBAN please' })

      expect(decide(p, evidence({ route: CaseRoute.Agent }), ANA_OPS).type).toBe('policyAllowed')
      expect(decide(p, evidence({ route: CaseRoute.Rules }), CY_COMPLIANCE).type).toBe('policyAllowed')
    })
  })

  describe('resend cannot change amount or currency', () => {
    it('blocks a resend whose parameters carry an amount or currency', () => {
      for (const key of ['amount', 'currency']) {
        const p = {
          ...proposal(FixAction.ResendCorrected, { creditorName: 'X' }),
          params: { creditorName: 'X', [key]: '1' },
        } as Proposal

        expect(decide(p, evidence())).toStrictEqual({
          type: 'policyBlocked',
          code: BlockCode.ResendChangesAmountOrCurrency,
          reason: `A resend cannot change ${key}`,
        })
      }
    })
  })

  describe('a sanctions match on the compliance route', () => {
    const regulatory = evidence({ route: CaseRoute.Compliance })
    const listed = {
      ...regulatory,
      payment: { ...regulatory.payment, creditor: { name: 'Viktor Morozoff', account: IBAN } },
    }
    const heldAfterResend = { ...regulatory, sanctionsHold: true as const }
    const info = proposal(FixAction.RequestInfo, { message: 'Source of funds, please' })
    const ret = proposal(FixAction.ReturnToSender)

    it('allows only a return, with two approvals, on a listed party or a held resend', () => {
      for (const e of [listed, heldAfterResend]) {
        expect([decide(ret, e, CY_COMPLIANCE), decide(info, e, CY_COMPLIANCE)]).toStrictEqual([
          {
            type: 'policyAllowed',
            approvalsRequired: ApprovalsRequired.Two,
            reason: 'Releasing the funds of a sanctions match needs two compliance approvals',
          },
          {
            type: 'policyBlocked',
            code: BlockCode.ActionNotAllowedOnRoute,
            reason:
              'request_info is not allowed on a sanctions match: the funds are held, and only a cleared match is returned',
          },
        ])
        expect([reviewerActions(e), approvalNeedsNote(FixAction.ReturnToSender, e)]).toStrictEqual([
          [FixAction.ReturnToSender],
          true,
        ])
      }
    })

    it('allows a return and a request for information on a regulatory case, with the usual approvals', () => {
      expect([decide(ret, regulatory, CY_COMPLIANCE).type, decide(info, regulatory, CY_COMPLIANCE).type]).toStrictEqual(
        ['policyAllowed', 'policyAllowed'],
      )
      expect(decide(ret, regulatory, CY_COMPLIANCE)).toMatchObject({ approvalsRequired: ApprovalsRequired.One })
      expect([reviewerActions(regulatory), approvalNeedsNote(FixAction.ReturnToSender, regulatory)]).toStrictEqual([
        [FixAction.ReturnToSender, FixAction.RequestInfo],
        false,
      ])
    })

    it('treats a listed party off the compliance route as no hold, and never offers escalate to a reviewer', () => {
      const offRoute = { ...listed, route: CaseRoute.Agent }

      expect([isSanctionsHold(offRoute), reviewerActions(offRoute)]).toStrictEqual([
        false,
        [FixAction.ReturnToSender, FixAction.ResendCorrected, FixAction.RequestInfo],
      ])
    })
  })

  describe('sanctions screening of a resend', () => {
    it.each([
      ['a listed name', { creditorName: 'Viktor Morozoff' }],
      ['a spelling variant', { creditorName: 'Viktor A. Morozov' }],
      ['a listed wallet address', { creditorAccount: '0x7F3A9C1D5E8B2046A1C9D3E7F5B80246ACDE1357' }],
    ])('blocks a resend to %s, by any proposer, without naming the list entry', (_name, params) => {
      const reason = "Sanctions screening matched the resend's creditor: the case is held for compliance"
      const e = evidence({ prior: [settledTo(IBAN)] })

      for (const proposer of [AGENT, ANA_OPS]) {
        const decision = decide(proposal(FixAction.ResendCorrected, params), e, proposer)

        expect(decision).toStrictEqual({ type: 'policyBlocked', code: BlockCode.SanctionsMatch, reason })
      }
    })

    it('allows a resend to a clear name, and screens nothing for other actions', () => {
      const e = evidence({ prior: [settledTo(IBAN)] })

      expect(decide(proposal(FixAction.ResendCorrected, { creditorName: 'Bob Smyth' }), e).type).toBe('policyAllowed')
      expect(decide(proposal(FixAction.ReturnToSender), e).type).toBe('policyAllowed')
    })
  })

  describe('amount limits at the boundary', () => {
    const currencies = [Currency.Eur, Currency.Usdc]

    const limits: ReadonlyArray<[FixAction, bigint, unknown]> = [
      [FixAction.ReturnToSender, MAX_RETURN_AMOUNT, {}],
      [FixAction.ResendCorrected, MAX_RESEND_AMOUNT, { creditorName: 'Bob' }],
    ]

    for (const currency of currencies) {
      for (const [action, limit, params] of limits) {
        const atLimit = major(limit, currency)
        const prior = [settledTo(IBAN, currency)]

        it.each([
          [atLimit - 1n, true],
          [atLimit, true],
          [atLimit + 1n, false],
        ])(`${action} in ${currency}: %s minor units allowed=%s`, (amount, isAllowed) => {
          const decision = decide(proposal(action, params), evidence({ amount, currency, prior }))

          expect(decision.type === 'policyAllowed').toBe(isAllowed)
          if (!isAllowed) expect(decision).toMatchObject({ code: BlockCode.AmountAboveLimit })
        })
      }
    }

    it('applies no limit to request_info', () => {
      const e = evidence({ amount: major(10_000_000n, Currency.Eur) })
      expect(decide(proposal(FixAction.RequestInfo, { message: 'hi' }), e).type).toBe('policyAllowed')
    })

    it('reads the limit in the payment currency scale', () => {
      const wrongScale = major(MAX_RETURN_AMOUNT, Currency.Eur) + 1n

      const decision = decide(
        proposal(FixAction.ReturnToSender),
        evidence({ amount: wrongScale, currency: Currency.Usdc }),
      )

      expect(decision.type).toBe('policyAllowed')
    })
  })

  describe('approvals required', () => {
    for (const currency of [Currency.Eur, Currency.Usdc]) {
      const dual = major(DUAL_APPROVAL_AMOUNT, currency)
      const prior = [settledTo(IBAN, currency)]

      it.each([
        [FixAction.ReturnToSender, {}, dual - 1n, ApprovalsRequired.One],
        [FixAction.ReturnToSender, {}, dual, ApprovalsRequired.Two],
        [FixAction.ReturnToSender, {}, dual + 1n, ApprovalsRequired.Two],
        [FixAction.ResendCorrected, { creditorName: 'Bob' }, dual - 1n, ApprovalsRequired.One],
        [FixAction.ResendCorrected, { creditorName: 'Bob' }, dual, ApprovalsRequired.Two],
        [FixAction.ResendCorrected, { creditorName: 'Bob' }, dual + 1n, ApprovalsRequired.Two],
        [FixAction.RequestInfo, { message: 'hi' }, dual * 5n, ApprovalsRequired.One],
      ])(`${currency}: %s, %j, %s minor units needs %s approvals`, (action, params, amount, approvals) => {
        const decision = decide(proposal(action, params), evidence({ amount, currency, prior }))
        expect(decision).toMatchObject({ type: 'policyAllowed', approvalsRequired: approvals })
      })
    }

    describe('resend to a new beneficiary', () => {
      const small = 100n

      const resend = (params: unknown, prior: readonly unknown[]): ReturnType<typeof decide> =>
        decide(proposal(FixAction.ResendCorrected, params), evidence({ amount: small, prior }))

      it('needs two approvals with no prior settled payment to the account', () => {
        expect(resend({ creditorName: 'Bob' }, [])).toMatchObject({ approvalsRequired: ApprovalsRequired.Two })

        expect(resend({ creditorName: 'Bob' }, [settledTo(OTHER_IBAN)])).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })
      })

      it('ignores prior payments that did not settle or used another currency', () => {
        const failed = payment({ status: PaymentStatus.Failed })
        const usdc = settledTo(IBAN, Currency.Usdc)

        expect(resend({ creditorName: 'Bob' }, [failed, usdc])).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })
      })

      it('ignores settled payments by another debtor to the same account', () => {
        const otherDebtor = payment({ status: PaymentStatus.Settled, debtor: 'GB29NWBK60161331926819' })

        expect(resend({ creditorName: 'Bob' }, [otherDebtor])).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })
      })

      it('needs one approval when the account settled before', () => {
        expect(resend({ creditorName: 'Bob' }, [settledTo(IBAN)])).toMatchObject({
          approvalsRequired: ApprovalsRequired.One,
        })
      })

      it('checks the corrected account, not the original', () => {
        const prior = [settledTo(IBAN)]

        expect(resend({ creditorAccount: OTHER_IBAN }, prior)).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })

        expect(resend({ creditorAccount: IBAN }, [settledTo(OTHER_IBAN)])).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })

        expect(resend({ creditorAccount: OTHER_IBAN }, [settledTo(OTHER_IBAN)])).toMatchObject({
          approvalsRequired: ApprovalsRequired.One,
        })
      })

      it('treats the same account on another network as new', () => {
        expect(resend({ network: 'base' }, [settledTo(IBAN)])).toMatchObject({
          approvalsRequired: ApprovalsRequired.Two,
        })
      })
    })

    it('needs two approvals for a human resend of a large amount', () => {
      const e = evidence({ amount: major(DUAL_APPROVAL_AMOUNT, Currency.Eur), prior: [settledTo(IBAN)] })

      expect(decide(proposal(FixAction.ResendCorrected, { creditorName: 'Bob' }), e, ANA_OPS)).toMatchObject({
        type: 'policyAllowed',
        approvalsRequired: ApprovalsRequired.Two,
      })
    })

    it('never needs more than two approvals and never allows above the limits (property)', () => {
      fc.assert(
        fc.property(
          fc.constantFrom(Currency.Eur, Currency.Usdc),
          fc.constantFrom(FixAction.ReturnToSender, FixAction.ResendCorrected),
          fc.bigInt({ min: 1n, max: 10n ** 15n }),
          (currency, action, amount) => {
            const params = action === FixAction.ResendCorrected ? { creditorName: 'Bob' } : {}
            const e = evidence({ amount, currency, prior: [settledTo(IBAN, currency)] })
            const decision = decide(proposal(action, params), e)
            const limit = major(action === FixAction.ReturnToSender ? MAX_RETURN_AMOUNT : MAX_RESEND_AMOUNT, currency)

            if (amount > limit) return decision.type === 'policyBlocked'

            const expected =
              amount >= major(DUAL_APPROVAL_AMOUNT, currency) ? ApprovalsRequired.Two : ApprovalsRequired.One

            return decision.type === 'policyAllowed' && decision.approvalsRequired === expected
          },
        ),
      )
    })
  })
})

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
