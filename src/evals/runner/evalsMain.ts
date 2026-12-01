import { writeFile } from 'node:fs/promises'

import { createAnthropicLlmClient } from '../../agent/llm/anthropicLlmClient'
import { loadEnv } from '../../config/env'
import { createDatabase, createPool } from '../../db'
import { createLogger } from '../../logger'
import { createSystemClock } from '../../types/clock'
import { createClientAgentProvider } from './agentProvider'
import { EvalRunRepository } from './evalRunRepository'
import { parseEvalsArgs } from './evalsCommand'
import { ExitCode, runEvalsCommand } from './evalsCommand'

import type { AgentProvider } from './agentProvider'
import type { EvalsCommand } from './evalsCommand'

/** `process.argv` starts with the node binary and the script path. */
const FIRST_USER_ARGUMENT = 2

const env = loadEnv()
const logger = createLogger(env.LOG_LEVEL)
const pool = createPool(env.DATABASE_URL)
const apiKey = env.ANTHROPIC_API_KEY

const command: EvalsCommand = {
  repository: new EvalRunRepository(createDatabase(pool)),
  clock: createSystemClock(),
  logger,
  agentModel: env.LLM_AGENT_MODEL,
  evalModel: env.LLM_EVAL_MODEL,
  writeFile: (path, text) => writeFile(path, `${text}\n`),
  write: (text) => process.stdout.write(`${text}\n`),
  realProvider:
    apiKey === undefined
      ? undefined
      : (model): AgentProvider => createClientAgentProvider(createAnthropicLlmClient({ apiKey, model }), model, logger),
}

try {
  process.exitCode = await runEvalsCommand(command, parseEvalsArgs(process.argv.slice(FIRST_USER_ARGUMENT)))
} catch (error) {
  logger.error({ err: error }, 'The eval run failed')
  process.exitCode = ExitCode.Unusable
} finally {
  await pool.end()
}
