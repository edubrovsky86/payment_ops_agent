import { parseArgs } from 'node:util'

import { ValidationError } from '../../errors'
import { EvalScenario } from '../../../contract/api/evalApi'
import { createScriptedAgentProvider } from './agentProvider'
import { formatEvalSetsReport } from './evalReport'
import { REAL_MODEL_CONCURRENCY, runEvalSets } from './evalRunner'
import { judgeAndSave } from './evalVerdict'

import type { Logger } from '../../logger'
import type { Clock } from '../../types/clock'
import type { AddressRegistry } from '../../../contract/rails/railTypes'
import type { AgentProvider } from './agentProvider'
import type { EvalRunStore } from './storedEvalRun'

/** Option value types of `parseArgs`. */
const ArgType = { Boolean: 'boolean', String: 'string' } as const

/** Exit codes of `npm run evals`. */
export const ExitCode = {
  Passed: 0,
  /** A hard gate failed or the score regressed. */
  Failed: 1,
  /** The command could not run: bad arguments or no API key for `--real`. */
  Unusable: 2,
} as const
export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode]

/** What the command is built from. */
export interface EvalsCommand {
  readonly repository: EvalRunStore
  readonly clock: Clock
  readonly logger: Logger
  /** The stablecoin scenario's address registry, which `lookup_address` answers from. */
  readonly addresses: AddressRegistry
  /** Builds the real-model provider for a model name. Absent when `ANTHROPIC_API_KEY` is not set. */
  readonly realProvider: ((model: string) => AgentProvider) | undefined
  readonly agentModel: string
  readonly evalModel: string
  readonly write: (text: string) => void
  /** Writes the report to a file, for a CI artifact. */
  readonly writeFile: (path: string, text: string) => Promise<void>
}

/**
 * Runs the main and the hard fixture set, stores both, prints the report and says whether the main set's gates and
 * regression check passed. The hard set is reported only: it never changes the exit code.
 * @param command - the repository, the clock and the model settings
 * @param args - what to run
 * @returns the process exit code
 */
export async function runEvalsCommand(command: EvalsCommand, args: EvalsArgs): Promise<ExitCode> {
  const agent = pickAgent(command, args)

  if (agent === undefined) {
    command.write('--real needs ANTHROPIC_API_KEY to be set')
    return ExitCode.Unusable
  }

  const runs = await runEvalSets({
    scenario: args.scenario,
    agent,
    clock: command.clock,
    ...(args.scenario === EvalScenario.Real ? { concurrency: REAL_MODEL_CONCURRENCY } : {}),
  })

  const assessment = await judgeAndSave(command.repository, runs)
  const report = formatEvalSetsReport(runs, assessment)

  command.write(report)
  if (args.reportFile !== undefined) await command.writeFile(args.reportFile, report)

  return assessment.passed ? ExitCode.Passed : ExitCode.Failed
}

function pickAgent(command: EvalsCommand, args: EvalsArgs): AgentProvider | undefined {
  if (args.scenario === EvalScenario.Real) {
    return command.realProvider?.(args.useEvalModel ? command.evalModel : command.agentModel)
  }

  return createScriptedAgentProvider(args.scenario, { logger: command.logger, addresses: command.addresses })
}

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
