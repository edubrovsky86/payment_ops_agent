import { describe, expect, it } from 'vitest'

import { CaseRouteOutcomeType } from '../../../cases/case-router.types'
import { assertNever } from '../../../../contract/errors/assert-never'

import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../../../cases/case-router.types'

/** A claimed case and the kind of outcome routing it must give. */
export interface CaseRouterContractCase {
  readonly claimed: ClaimedCase
  readonly expected: CaseRouteOutcome['type']
}

/** A router and the cases to route, covering every outcome the router can give. */
export interface CaseRouterContractFixture {
  readonly router: CaseRouter
  readonly cases: readonly CaseRouterContractCase[]
}

function expectNonEmpty<T extends string>(value: T): T {
  expect(value).not.toBe('')
  return value
}

function outcomeShape(outcome: CaseRouteOutcome): CaseRouteOutcome {
  switch (outcome.type) {
    case CaseRouteOutcomeType.CaseProposed:
      return { type: outcome.type, proposalId: expectNonEmpty(outcome.proposalId) }
    case CaseRouteOutcomeType.CaseEscalated:
      return { type: outcome.type, reason: expectNonEmpty(outcome.reason) }
    case CaseRouteOutcomeType.CaseLeaseLost:
      return { type: outcome.type }
    default:
      return assertNever(outcome)
  }
}

/**
 * Registers the contract every `CaseRouter` must pass.
 * @param name - name of the implementation under test
 * @param createFixture - builds a router and cases with their expected outcomes
 */
export function describeCaseRouterContract(
  name: string,
  createFixture: () => Promise<CaseRouterContractFixture>,
): void {
  describe(`${name} case router contract`, () => {
    it('gives each claimed case the outcome it requires, with the fields of that outcome', async () => {
      const f = await createFixture()

      for (const { claimed, expected } of f.cases) {
        const outcome = await f.router.routeCase(claimed)

        expect(outcome.type).toBe(expected)
        expect(outcome).toStrictEqual(outcomeShape(outcome))
      }
    })

    it('covers every outcome type in its fixture', async () => {
      const f = await createFixture()

      expect(new Set(f.cases.map((c) => c.expected))).toStrictEqual(
        new Set<CaseRouteOutcome['type']>(['caseProposed', 'caseEscalated', 'caseLeaseLost']),
      )
    })
  })
}
