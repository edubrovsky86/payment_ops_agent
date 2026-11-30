import { EvalScenario } from '../../../contract/api/evalApi'
import { loadEvalFixtures } from '../fixtures'
import { createScriptedAgentProvider } from './agentProvider'
import { assessBatch } from './assessBatch'
import { formatEvalReport } from './evalReport'
import { REAL_MODEL_CONCURRENCY, runEvals } from './evalRunner'

import type { Logger } from '../../logger'
import type { Clock } from '../../types/clock'
import type { AgentProvider } from './agentProvider'
import type { EvalsArgs } from './evalsArgs'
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

/** What the command is built from. */
export interface EvalsCommand {
  readonly repository: Pick<EvalRunRepository, 'save' | 'lastPassingRun'>
  readonly clock: Clock
  readonly logger: Logger
  /** Builds the real-model provider for a model name. Absent when `ANTHROPIC_API_KEY` is not set. */
  readonly realProvider: ((model: string) => AgentProvider) | undefined
  readonly agentModel: string
  readonly evalModel: string
  readonly write: (text: string) => void
  /** Writes the report to a file, for a CI artifact. */
  readonly writeFile: (path: string, text: string) => Promise<void>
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

  const assessment = await assessBatch(command.repository, batch)

  await command.repository.save(batch, assessment.passed)

  const report = formatEvalReport(batch, assessment)

  command.write(report)
  if (args.reportFile !== undefined) await command.writeFile(args.reportFile, report)

  return assessment.passed ? ExitCode.Passed : ExitCode.Failed
}

function pickAgent(command: EvalsCommand, args: EvalsArgs): AgentProvider | undefined {
  if (args.scenario === EvalScenario.Real) {
    return command.realProvider?.(args.useEvalModel ? command.evalModel : command.agentModel)
  }

  return createScriptedAgentProvider(args.scenario, command.logger)
}
