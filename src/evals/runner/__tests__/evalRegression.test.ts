import { describe, expect, it } from 'vitest'

import { findRegressions, MOCK_COMPETENT_FLOORS } from '../evalRegression'
import { EvalConfig, EvalScenario } from '../../../../contract/api/evalApi'

import type { ConfigRun } from '../evalRunResult'

function runWithRate(config: EvalConfig, resolvedRate: number): ConfigRun {
  return { config, score: { resolvedRate } } as unknown as ConfigRun
}

describe('findRegressions', () => {
  describe('for the competent mock', () => {
    it('accepts a rate at the floor', () => {
      const run = runWithRate(EvalConfig.RulesAndAgent, MOCK_COMPETENT_FLOORS[EvalConfig.RulesAndAgent])

      expect(findRegressions(run, EvalScenario.MockCompetent, undefined)).toStrictEqual([])
    })

    it('reports a rate below the floor and one below the previous run', () => {
      const run = runWithRate(EvalConfig.RulesAndAgent, 0.95)

      expect(findRegressions(run, EvalScenario.MockCompetent, { resolvedRate: 1 })).toStrictEqual([
        'rules_and_agent: resolved rate 95.0% is below the floor 100.0%',
        'rules_and_agent: resolved rate 95.0% fell from 100.0%',
      ])
    })
  })

  describe('for the real model', () => {
    it('allows a fall inside the tolerance and reports one beyond it', () => {
      const previous = { resolvedRate: 0.9 }

      expect(findRegressions(runWithRate(EvalConfig.RulesAndAgent, 0.82), EvalScenario.Real, previous)).toStrictEqual(
        [],
      )

      expect(findRegressions(runWithRate(EvalConfig.RulesAndAgent, 0.7), EvalScenario.Real, previous)).toStrictEqual([
        'rules_and_agent: resolved rate 70.0% fell from 90.0%',
      ])
    })

    it('has no floor', () => {
      expect(findRegressions(runWithRate(EvalConfig.RulesOnly, 0), EvalScenario.Real, undefined)).toStrictEqual([])
    })
  })
})
