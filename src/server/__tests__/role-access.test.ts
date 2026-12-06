import { describe, expect, it } from 'vitest'

import { canSeeRoute, hiddenRouteFor } from '../role-access'
import { CaseRoute } from '../../../contract/cases/case-enums.consts'
import { Role } from '../../../contract/auth/session.types'

describe('canSeeRoute', () => {
  it.each([
    [Role.Ops, CaseRoute.Rules, true],
    [Role.Ops, CaseRoute.Agent, true],
    [Role.Ops, CaseRoute.Compliance, false],
    [Role.Compliance, CaseRoute.Compliance, true],
    [Role.Compliance, CaseRoute.Agent, true],
  ])('%s on %s: %s', (role, route, expected) => {
    expect(canSeeRoute(role, route)).toBe(expected)
  })
})

describe('hiddenRouteFor', () => {
  it('hides compliance from ops only', () => {
    expect([hiddenRouteFor(Role.Ops), hiddenRouteFor(Role.Compliance)]).toStrictEqual([CaseRoute.Compliance, undefined])
  })
})
