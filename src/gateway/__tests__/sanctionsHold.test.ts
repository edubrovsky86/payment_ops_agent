import { describe, expect, it } from 'vitest'
import { evidenceFixture } from './evidenceFixture'
import { heldForSanctions } from '../policy/sanctionsHold'
import { CaseRoute } from '../../../contract/cases/caseEnums.consts'

describe('heldForSanctions', () => {
  it('moves the evidence to compliance and marks the hold', () => {
    const evidence = evidenceFixture()

    expect(heldForSanctions(evidence)).toStrictEqual({ ...evidence, route: CaseRoute.Compliance, sanctionsHold: true })
  })
})
