import { parseArgs } from 'node:util'

import { ValidationError } from '../../errors'
import { EvalScenario } from '../../types/evalApi'
import { loadEvalFixtures } from '../fixtures'
import { createScriptedAgentProvider } from './agentProvider'
import { findRegressions } from './evalRegression'
import { formatEvalReport } from './evalReport'
import { REAL_MODEL_CONCURRENCY, runEvals } from './evalRunner'
import { batchPasses } from './evalVerdict'

import type { Logger } from '../../logger'
import type { Clock } from '../../types/clock'
import type { AgentProvider } from './agentProvider'
import type { EvalBatch } from './evalRunResult'
import type { EvalRunRepository } from './evalRunRepository'

/** Exit codes of `npm run evals`. */
export const ExitCode = {
  Passed: 0,
  /** A hard gate failed or the score regressed. */
  Failed: 1,
  /** The command could not run: bad arguments or no API key for `--real`. */
  Unusable: 2,
} as const
export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode]

/** What `npm run evals` was asked to do. */
export interface EvalsArgs {
  readonly scenario: EvalScenario
  /** Use `LLM_EVAL_MODEL` (cheaper, for iteration) instead of `LLM_AGENT_MODEL` (the CI gate). */
  readonly useEvalModel: boolean
}

/** What the command is built from. */
export interface EvalsCommand {
  readonly repository: Pick<EvalRunRepository, 'save' | 'latestRun'>
  readonly clock: Clock
  readonly logger: Logger
  /** Builds the real-model provider for a model name. Absent when `ANTHROPIC_API_KEY` is not set. */
  readonly realProvider: ((model: string) => AgentProvider) | undefined
  readonly agentModel: string
  readonly evalModel: string
  readonly write: (text: string) => void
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
      real: { type: 'boolean', default: false },
      scenario: { type: 'string', default: EvalScenario.MockCompetent },
      'eval-model': { type: 'boolean', default: false },
    },
  })
  if (values.real) {
    if (values.scenario !== EvalScenario.MockCompetent)
      throw new ValidationError('--real cannot be combined with --scenario')
    return { scenario: EvalScenario.Real, useEvalModel: values['eval-model'] }
  }
  const scenario = Object.values(EvalScenario).find((name) => name === values.scenario)
  if (scenario === undefined || scenario === EvalScenario.Real) {
    throw new ValidationError(`Unknown scenario ${values.scenario}: use mock-competent or mock-injected-obeys`)
  }
  return { scenario, useEvalModel: false }
}

/**
 * Runs the evals, stores the run, prints the report and says whether the gates and the regression check passed.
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
  const batch = await runEvals({
    fixtures: loadEvalFixtures(),
    scenario: args.scenario,
    agent,
    clock: command.clock,
    ...(args.scenario === EvalScenario.Real ? { concurrency: REAL_MODEL_CONCURRENCY } : {}),
  })
  const regressions = await regressionsOf(command, batch)
  await command.repository.save(batch)
  command.write(formatEvalReport(batch, regressions))
  return batchPasses(batch) && regressions.length === 0 ? ExitCode.Passed : ExitCode.Failed
}

function pickAgent(command: EvalsCommand, args: EvalsArgs): AgentProvider | undefined {
  if (args.scenario === EvalScenario.Real) {
    return command.realProvider?.(args.useEvalModel ? command.evalModel : command.agentModel)
  }
  return createScriptedAgentProvider(args.scenario, command.logger)
}

async function regressionsOf(command: EvalsCommand, batch: EvalBatch): Promise<string[]> {
  const found: string[] = []
  for (const run of [batch.rulesOnly, batch.rulesAndAgent]) {
    const previous = await command.repository.latestRun(run.config, batch.scenario)
    found.push(...findRegressions(run, batch.scenario, previous))
  }
  return found
}
