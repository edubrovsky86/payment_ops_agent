import { describe, expect, it } from 'vitest'

import { overviewResponseSchema } from '../../../../contract/api/overview-api.types'
import { Role } from '../../../../contract/auth/session.types'
import { type CaseStatus } from '../../../../contract/cases/case-enums.consts'
import { hiddenComplianceCases, summarizeSuspense } from '../overview-summary'

function overviewOf(options: {
  sepa?: string
  stable?: string
  open?: Partial<Record<CaseStatus, number>>
  compliance?: number
}) {
  return overviewResponseSchema.parse({
    suspense: [
      { rail: 'sepa', currency: 'EUR', balance: options.sepa ?? '0' },
      { rail: 'stablecoin', currency: 'USDC', balance: options.stable ?? '0' },
    ],
    caseCounts: {
      new: 0,
      processing: 0,
      needs_review: 0,
      awaiting_info: 0,
      escalated: 0,
      closed: 12,
      ...options.open,
    },
    complianceCaseCount: options.compliance ?? 0,
  })
}

describe('summarizeSuspense', () => {
  it('reports cleared when suspense is zero and every case is closed', () => {
    expect(summarizeSuspense(overviewOf({}), Role.Ops)).toStrictEqual({ type: 'suspenseCleared' })
  })

  it('reports money held by the open cases', () => {
    const overview = overviewOf({ sepa: '125000', open: { needs_review: 2, escalated: 1 } })

    expect(summarizeSuspense(overview, Role.Compliance)).toStrictEqual({ type: 'suspenseHeld', openCases: 3 })
  })

  it('reports zero suspense with open cases, such as one waiting for the customer', () => {
    const overview = overviewOf({ open: { awaiting_info: 1 } })

    expect(summarizeSuspense(overview, Role.Ops)).toStrictEqual({ type: 'suspenseEmptyCasesOpen', openCases: 1 })
  })

  it('flags money in suspense that no case explains', () => {
    expect(summarizeSuspense(overviewOf({ stable: '1' }), Role.Compliance)).toStrictEqual({
      type: 'suspenseUnexplained',
    })
  })

  it('does not flag it for ops while compliance cases exist that ops cannot see', () => {
    const overview = overviewOf({ sepa: '900', compliance: 2 })

    expect(summarizeSuspense(overview, Role.Ops)).toStrictEqual({ type: 'suspenseHeld', openCases: 0 })
  })
})

describe('hiddenComplianceCases', () => {
  it('counts compliance cases for ops only', () => {
    const overview = overviewOf({ compliance: 3 })

    expect([hiddenComplianceCases(overview, Role.Ops), hiddenComplianceCases(overview, Role.Compliance)]).toStrictEqual(
      [3, 0],
    )
  })
})
