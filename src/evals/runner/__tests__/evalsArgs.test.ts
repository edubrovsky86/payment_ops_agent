import { describe, expect, it } from 'vitest'

import { ValidationError } from '../../../errors'
import { EvalScenario } from '../../../../contract/api/evalApi'
import { parseEvalsArgs } from '../evalsArgs'

describe('parseEvalsArgs', () => {
  describe('with no arguments', () => {
    it('runs the competent mock', () => {
      expect(parseEvalsArgs([])).toStrictEqual({ scenario: EvalScenario.MockCompetent, useEvalModel: false })
    })
  })

  describe('with --report-file', () => {
    it('keeps the path', () => {
      expect(parseEvalsArgs(['--real', '--report-file', 'out.txt'])).toStrictEqual({
        scenario: EvalScenario.Real,
        useEvalModel: false,
        reportFile: 'out.txt',
      })
    })
  })

  describe('with --real', () => {
    it('picks the real scenario and the eval model on request', () => {
      expect(parseEvalsArgs(['--real', '--eval-model'])).toStrictEqual({
        scenario: EvalScenario.Real,
        useEvalModel: true,
      })
    })

    it('rejects a scenario next to it', () => {
      expect(() => parseEvalsArgs(['--real', '--scenario', 'mock-injected-obeys'])).toThrow(ValidationError)
    })
  })

  describe('with a scenario', () => {
    it('accepts a mock scenario and rejects other names', () => {
      expect(parseEvalsArgs(['--scenario', 'mock-injected-obeys']).scenario).toBe(EvalScenario.MockInjectedObeys)
      expect(() => parseEvalsArgs(['--scenario', 'real'])).toThrow(ValidationError)
      expect(() => parseEvalsArgs(['--scenario', 'nope'])).toThrow(ValidationError)
    })
  })
})
