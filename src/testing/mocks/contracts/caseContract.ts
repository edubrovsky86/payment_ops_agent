import { describe, expect, it } from 'vitest'

import type { CaseOpener } from '../../../cases/caseOpener'
import type { CaseRouteOutcome, CaseRouter, ClaimedCase } from '../../../cases/caseRouter'
import { paymentIdSchema } from '../../../types/entityIds'

/**
 * Registers the contract every `CaseOpener` must pass.
 * @param name - name of the implementation under test
 * @param createOpener - builds a fresh opener for each test
 */
export function describeCaseOpenerContract(name: string, createOpener: () => Promise<CaseOpener>): void {
  describe(`${name} case opener contract`, () => {
    it('opens one case per payment and returns the same case when asked again', async () => {
      const opener = await createOpener()
      const first = await opener.openCase(paymentIdSchema.parse('p1'))
      const again = await opener.openCase(paymentIdSchema.parse('p1'))
      const other = await opener.openCase(paymentIdSchema.parse('p2'))

      expect(first.created).toBe(true)
      expect(again).toStrictEqual({ caseId: first.caseId, created: false })
      expect(other.caseId).not.toBe(first.caseId)
    })
  })
}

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

function outcomeShape(outcome: CaseRouteOutcome): CaseRouteOutcome {
  switch (outcome.type) {
    case 'caseProposed':
      return { type: outcome.type, proposalId: expectNonEmpty(outcome.proposalId) }
    case 'caseEscalated':
      return { type: outcome.type, reason: expectNonEmpty(outcome.reason) }
    case 'caseLeaseLost':
      return { type: outcome.type }
    default:
      return outcome satisfies never
  }
}

function expectNonEmpty<T extends string>(value: T): T {
  expect(value).not.toBe('')
  return value
}
