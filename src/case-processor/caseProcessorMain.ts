import { randomUUID } from 'node:crypto'

import { CASE_LEASE_MS } from '../cases/caseLimits'
import { loadEnv } from '../config/env'
import { createDatabase, createPool } from '../db'
import { createLogger } from '../logger'
import { CaseProcessor } from './caseProcessor'
import { runCaseProcessorLoop } from './caseProcessorLoop'
import { installShutdown } from './caseProcessorShutdown'
import { PostgresCaseQueue } from './caseQueue'
import { EscalatingCaseRouter } from './escalatingCaseRouter'

import type { CaseRouter } from '../cases/caseRouter'
import type { Logger } from '../logger'
import type { CaseEscalator } from './caseQueue'

/** Builds the router. The placeholder escalates every case until the real router replaces it. */
function createCaseRouter(escalator: CaseEscalator, logger: Logger, production: boolean): CaseRouter {
  logger.warn('No case router is configured: every case is escalated')
  return new EscalatingCaseRouter(escalator, logger, production)
}

function main(): void {
  const env = loadEnv()
  const logger = createLogger(env.LOG_LEVEL)
  const db = createDatabase(createPool(env.DATABASE_URL))
  const workerId = `case-processor-${randomUUID()}`
  const queue = new PostgresCaseQueue(db, { workerId, leaseMs: CASE_LEASE_MS })
  const workerLogger = logger.child({ workerId })
  const processor = new CaseProcessor(
    queue,
    createCaseRouter(queue, workerLogger, env.NODE_ENV === 'production'),
    workerLogger,
  )
  const stop = new AbortController()
  const loopDone = runCaseProcessorLoop(processor, stop.signal, logger)
  installShutdown(
    {
      stop,
      loopDone: () => loopDone,
      releaseInFlight: () => processor.releaseInFlight(),
      closeDatabase: () => db.destroy(),
    },
    process,
    logger,
  )
  logger.info({ workerId }, 'Case processor started')
}

try {
  main()
} catch (err) {
  process.stderr.write(`Startup failed: ${String(err)}\n`)
  process.exit(1)
}
