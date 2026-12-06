import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { createAnthropicLlmClient } from '../agent/llm/create-anthropic-llm-client'
import { loadEnv } from '../config/env'
import { createDatabase } from '../db/database'
import { createPool } from '../db/create-pool'
import { createLogger } from '../logger/logger'
import { loadStablecoinScenario } from '../rails/stablecoin-sim/stablecoin-scenario'
import { createSystemClock } from '../clock/clock'
import { createClientAgentProvider } from './pipeline/agent-provider'
import { EvalRunRepository } from './eval-run.repository'
import { parseEvalsArgs } from './evals-command'
import { ExitCode, runEvalsCommand } from './evals-command'

import type { AgentProvider } from './pipeline/agent-provider'
import type { EvalsCommand } from './evals-command'

/** `process.argv` starts with the node binary and the script path. */
const FIRST_USER_ARGUMENT = 2
/** The scenario the demo's simulated chain runs: its address registry is what `lookup_address` answers from. */
const STABLECOIN_SCENARIO_FILE = path.join(import.meta.dirname, '../../scenarios/stablecoin/default.json')

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const pool = createPool(env.DATABASE_URL)
const apiKey = env.ANTHROPIC_API_KEY
const { networkAddresses: addresses } = await loadStablecoinScenario(STABLECOIN_SCENARIO_FILE)

const command: EvalsCommand = {
  repository: new EvalRunRepository(createDatabase(pool)),
  clock: createSystemClock(),
  logger,
  addresses,
  agentModel: env.LLM_AGENT_MODEL,
  evalModel: env.LLM_EVAL_MODEL,
  writeFile: (path, text) => writeFile(path, `${text}\n`),
  write: (text) => process.stdout.write(`${text}\n`),
  realProvider:
    apiKey === undefined
      ? undefined
      : (model): AgentProvider =>
          createClientAgentProvider(createAnthropicLlmClient({ apiKey, model }), model, { logger, addresses }),
}

try {
  process.exitCode = await runEvalsCommand(command, parseEvalsArgs(process.argv.slice(FIRST_USER_ARGUMENT)))
} catch (error) {
  logger.error({ err: error }, 'The eval run failed')
  process.exitCode = ExitCode.Unusable
} finally {
  await pool.end()
}
