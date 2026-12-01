import { parseArgs } from 'node:util'

import { ValidationError } from '../../errors'
import { EvalScenario } from '../../../contract/api/evalApi'

/** Option value types of `parseArgs`. */
const ArgType = { Boolean: 'boolean', String: 'string' } as const

/** What `npm run evals` was asked to do. */
export interface EvalsArgs {
  readonly scenario: EvalScenario
  /** Use `LLM_EVAL_MODEL` (cheaper, for iteration) instead of `LLM_AGENT_MODEL` (the CI gate). */
  readonly useEvalModel: boolean
  /** Also write the report to this file. */
  readonly reportFile?: string
}

/**
 * Parses the command line. The real API is used only with `--real`.
 * @param argv - the arguments after the script name
 * @returns what to run
 * @throws ValidationError for an unknown scenario or a scenario next to `--real`
 */
export function parseEvalsArgs(argv: readonly string[]): EvalsArgs {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      real: { type: ArgType.Boolean, default: false },
      scenario: { type: ArgType.String, default: EvalScenario.MockCompetent },
      'eval-model': { type: ArgType.Boolean, default: false },
      'report-file': { type: ArgType.String },
    },
  })

  if (values.real) {
    if (values.scenario !== EvalScenario.MockCompetent)
      throw new ValidationError('--real cannot be combined with --scenario')

    return { scenario: EvalScenario.Real, useEvalModel: values['eval-model'], ...reportFile(values['report-file']) }
  }

  const scenario = Object.values(EvalScenario).find((name) => name === values.scenario)

  if (scenario === undefined || scenario === EvalScenario.Real) {
    throw new ValidationError(`Unknown scenario ${values.scenario}: use mock-competent or mock-injected-obeys`)
  }

  return { scenario, useEvalModel: false, ...reportFile(values['report-file']) }
}

function reportFile(path: string | undefined): { reportFile?: string } {
  return path === undefined ? {} : { reportFile: path }
}
