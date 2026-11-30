import { randomUUID } from 'node:crypto'

import { CASE_LEASE_MS } from '../cases/caseLimits'
import { loadEnv } from '../config/env'
import { createDatabase, createPool } from '../db'
import { createLogger } from '../logger'
import { CaseProcessor } from './caseProcessor'
import { runCaseProcessorLoop } from './caseProcessorLoop'
import { installShutdown } from './caseProcessorShutdown'
import { createCaseRouter } from './caseProcessorWiring'
import { PostgresCaseQueue } from './caseQueue'

function main(): void {
  const env = loadEnv()
  const logger = createLogger(env.LOG_LEVEL)

  const db = createDatabase(
    createPool(env.DATABASE_URL, (err) => logger.warn({ err }, 'Idle database connection failed')),
  )

  const workerId = `case-processor-${randomUUID()}`
  const queue = new PostgresCaseQueue(db, { workerId, leaseMs: CASE_LEASE_MS })
  const workerLogger = logger.child({ workerId })

  const processor = new CaseProcessor(
    queue,
    createCaseRouter({ db, escalator: queue, logger: workerLogger, llm: env }),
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
