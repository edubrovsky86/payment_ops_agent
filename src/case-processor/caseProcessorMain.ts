import { randomUUID } from 'node:crypto'

import { CASE_LEASE_MS } from '../cases/caseStore'
import { loadEnv } from '../config/env'
import { createDatabase } from '../db/database'
import { createPool } from '../db/createPool'
import { createLogger } from '../logger/logger'
import { CaseProcessor } from './caseProcessor'
import { runCaseProcessorLoop } from './caseProcessorLoop'
import { installShutdown } from './caseProcessorShutdown'
import { createCaseRouter } from './caseProcessorWiring'
import { PostgresCaseQueue } from './caseQueue'
import { Heartbeat } from './processorHealth'
import { startHealthServer } from './healthServer'
import { createSystemClock } from '../clock/clock'

function main(): void {
  const env = loadEnv()
  const logger = createLogger(env.LOG_LEVEL)

  const db = createDatabase(
    createPool(env.DATABASE_URL, {
      max: env.DB_POOL_MAX,
      onError: (err) => logger.warn({ err }, 'Idle database connection failed'),
    }),
  )

  const workerId = `case-processor-${randomUUID()}`
  const queue = new PostgresCaseQueue(db, { workerId, leaseMs: CASE_LEASE_MS })
  const workerLogger = logger.child({ workerId })

  const processor = new CaseProcessor(
    queue,
    createCaseRouter({ db, queue, logger: workerLogger, llm: env }),
    workerLogger,
  )

  const heartbeat = new Heartbeat(createSystemClock())
  if (env.PROCESSOR_HEALTH_PORT !== undefined) startHealthServer(env.PROCESSOR_HEALTH_PORT, heartbeat, logger)

  const stop = new AbortController()
  const loopDone = runCaseProcessorLoop(heartbeat.around(processor), stop.signal, logger)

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
