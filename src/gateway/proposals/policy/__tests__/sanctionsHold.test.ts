import { describe, expect, it } from 'vitest'
import { evidenceFixture } from '../../../../testing/evidenceFixture'
import { heldForSanctions } from '../sanctionsHold'
import { CaseRoute } from '../../../../../contract/cases/case.enums'

describe('heldForSanctions', () => {
  it('moves the evidence to compliance and marks the hold', () => {
    const evidence = evidenceFixture()

    expect(heldForSanctions(evidence)).toStrictEqual({ ...evidence, route: CaseRoute.Compliance, sanctionsHold: true })
  })
})
