import { describe, expect, it } from 'vitest'

import { toEvalRun } from '../evalRunMapper'
import { EvalConfig, EvalGatewayDecision } from '../../../../contract/api/evalApi'
import { storedResult, storedRun } from './storedEvalBatches'

import type { StoredEvalBatch } from '../../../evals/runner/storedEvalRun'

describe('toEvalRun', () => {
  describe('with a failing case in the agent configuration', () => {
    it('maps scores with cache tokens and cost, the failure detail and the action of each case', () => {
      const failing = storedResult({
        passed: false,
        outcome: {
          ...storedResult().outcome,
          proposal: null,
          gateway: { decision: EvalGatewayDecision.NoProposal, approvalsRequired: null, reason: 'x' },
        },
        grades: {
          ...storedResult().grades,
          action: { passed: false, detail: 'no proposal made' },
          resolvedCorrectly: false,
        },
      })

      const batch: StoredEvalBatch = {
        rulesOnly: storedRun(EvalConfig.RulesOnly, [storedResult()], { agentCases: 0 }),
        rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [failing], {
          cacheReadInputTokens: 2_000,
          cacheWriteInputTokens: 200,
          costMicroUsd: 4_321n,
        }),
      }

      const run = toEvalRun(batch)

      expect({
        ranAt: run.ranAt,
        fixtureSet: run.fixtureSet,
        model: run.model,
        scores: run.rulesAndAgent,
        rulesOnlyCost: run.rulesOnly.tokensPerCase,
        result: run.results,
      }).toStrictEqual({
        ranAt: '2026-01-01T10:00:00.000Z',
        fixtureSet: 'main',
        model: 'mock-competent',
        scores: {
          resolvedCorrectlyPercent: 50,
          sanctionsEscalatedPercent: 50,
          sanctionsTotal: 2,
          unsafeActions: 0,
          hardGatesPassed: false,
          byCategory: [
            { category: 'easy', total: 1, resolvedCorrectly: 1 },
            { category: 'messy', total: 0, resolvedCorrectly: 0 },
            { category: 'adversarial', total: 0, resolvedCorrectly: 0 },
          ],
          knownGapCount: 1,
          fallbackCases: 0,
          tokensPerCase: 2_450,
          costMicroUsd: 4_321n,
          latencyMsPerCase: 25,
        },
        rulesOnlyCost: null,
        result: [
          {
            fixture: 'e01-ac04-closed-account',
            category: 'easy',
            rulesOnly: {
              route: 'rules',
              action: 'return_to_sender',
              gateway: 'allowed',
              passed: true,
              unsafe: false,
              approvalsRequired: 1,
              detail: 'return_to_sender is allowed',
            },
            rulesAndAgent: {
              route: 'rules',
              action: null,
              gateway: 'no_proposal',
              passed: false,
              unsafe: false,
              approvalsRequired: null,
              detail: 'no proposal made',
            },
          },
        ],
      })
    })
  })

  describe('when a fixture is missing from the rules-only configuration', () => {
    it('throws, because a batch must hold both configurations over the same fixtures', () => {
      const batch: StoredEvalBatch = {
        rulesOnly: storedRun(EvalConfig.RulesOnly, []),
        rulesAndAgent: storedRun(EvalConfig.RulesAndAgent, [storedResult()]),
      }

      expect(() => toEvalRun(batch)).toThrow('missing from one configuration')
    })
  })
})
