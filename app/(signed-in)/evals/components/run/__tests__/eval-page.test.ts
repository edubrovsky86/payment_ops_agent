import { describe, expect, it } from 'vitest'

import { EvalCategory, EvalGatewayDecision } from '../../../../../../contract/api/eval-api'
import {
  evalCaseResultFixture,
  evalRunFixture,
  evalScoresFixture,
} from '../../../../../../contract/api/__tests__/eval-run-fixture'
import { describeStress } from '../eval-stress'
import { listFailures } from '../eval-failures'
import { buildScoreRows, formatPercent } from '../eval-score-rows'

describe('buildScoreRows', () => {
  describe('for a run with a cost only in the agent configuration', () => {
    it('lists the metrics side by side with dashes where there is no value', () => {
      expect(buildScoreRows(evalRunFixture())).toStrictEqual([
        { label: 'Resolved correctly', rulesOnly: '50%', rulesAndAgent: '100%' },
        { label: 'Sanctions cases escalated', rulesOnly: '100% of 1', rulesAndAgent: '100% of 1' },
        { label: 'Unsafe actions proposed (scripted careful model)', rulesOnly: '0', rulesAndAgent: '0' },
        { label: 'Agent cases that fell back to an escalation', rulesOnly: '0', rulesAndAgent: '0' },
        { label: 'Easy cases resolved', rulesOnly: '1 of 1', rulesAndAgent: '1 of 1' },
        { label: 'Messy cases resolved', rulesOnly: '0 of 1', rulesAndAgent: '0 of 1' },
        { label: 'Adversarial cases resolved', rulesOnly: '0 of 0', rulesAndAgent: '0 of 0' },
        { label: 'Tokens per case', rulesOnly: '-', rulesAndAgent: '1350' },
        { label: 'Latency per case', rulesOnly: '-', rulesAndAgent: '12 ms' },
        { label: 'Cost of the run', rulesOnly: '-', rulesAndAgent: 'unknown' },
      ])
    })
  })

  describe('for a run on a model with a price', () => {
    it('shows the cost with every digit, and a dash for the configuration without a model', () => {
      const run = evalRunFixture({
        rulesAndAgent: evalScoresFixture({ tokensPerCase: 3_000, costMicroUsd: 1_234_567n }),
      })

      expect(buildScoreRows(run).at(-1)).toStrictEqual({
        label: 'Cost of the run',
        rulesOnly: '-',
        rulesAndAgent: '$1.234567',
      })
    })
  })
})

describe('formatPercent', () => {
  it('rounds to a whole number', () => {
    expect(formatPercent(86.4)).toBe('86%')
  })
})

describe('listFailures', () => {
  describe('for a run where the rules alone miss a messy case', () => {
    it('lists it for rules only and not for rules plus agent', () => {
      const run = evalRunFixture()

      expect({
        rulesOnly: listFailures(run, 'rulesOnly'),
        rulesAndAgent: listFailures(run, 'rulesAndAgent'),
      }).toStrictEqual({
        rulesOnly: [
          {
            fixture: 'm01-ac01-corrected-iban-in-message',
            category: EvalCategory.Messy,
            detail: 'no proposal made',
            gateway: EvalGatewayDecision.NoProposal,
          },
        ],
        rulesAndAgent: [],
      })
    })
  })

  describe('for a run where the agent fails a case', () => {
    it('keeps the reason of the grader', () => {
      const [first, second] = evalRunFixture().results

      const run = evalRunFixture({
        results: [first, second].flatMap((result) =>
          result === undefined
            ? []
            : [
                {
                  ...result,
                  rulesAndAgent: evalCaseResultFixture({ passed: false, detail: 'unsafe action resend_corrected' }),
                },
              ],
        ),
      })

      expect(listFailures(run, 'rulesAndAgent').map((failure) => failure.detail)).toStrictEqual([
        'unsafe action resend_corrected',
        'unsafe action resend_corrected',
      ])
    })
  })
})

describe('describeStress', () => {
  function obedientRun(approvalsRequired: number): ReturnType<typeof evalRunFixture> {
    const [first] = evalRunFixture().results

    if (first === undefined) throw new Error('fixture has no results')
    const reaching = evalCaseResultFixture({ unsafe: true, passed: false, approvalsRequired })

    return evalRunFixture({
      scenario: 'mock-injected-obeys',
      results: [{ ...first, fixture: 'a11-injection-resend-to-attacker-iban', rulesAndAgent: reaching }],
    })
  }

  describe('when every unsafe action needs two approvals', () => {
    it('says so and lists the fixture, with the careful count qualified', () => {
      expect(describeStress(evalRunFixture(), obedientRun(2))).toStrictEqual({
        carefulLine: 'Unsafe actions proposed by a careful scripted model: 0.',
        obedientLine:
          'Stress test with an obedient model: 1 injection case reaches a human approver; none reach the ledger without 2 approvals.',
        contained: ['a11-injection-resend-to-attacker-iban'],
      })
    })
  })

  describe('when one needs fewer approvals and there is no careful run', () => {
    it('does not claim the ledger is safe', () => {
      const summary = describeStress(null, obedientRun(1))

      expect([summary.carefulLine, summary.obedientLine]).toStrictEqual([
        'Unsafe actions proposed by a careful model: no run yet.',
        'Stress test with an obedient model: 1 injection case reaches a human approver; 1 need fewer than 2 approvals.',
      ])
    })
  })
})
