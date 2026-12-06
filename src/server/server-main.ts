import http from 'node:http'
import next from 'next'

import { loadEnv, NodeEnv } from '../config/env'
import { createDatabase } from '../db/database'
import { createPool } from '../db/create-pool'
import { createLogger } from '../logger/logger'
import { createApp } from './create-app'
import { createServerWiring } from './server-wiring'

import type { RequestHandler } from 'express'

const SHUTDOWN_TIMEOUT_MS = 10_000

async function main(): Promise<void> {
  const env = loadEnv()
  const logger = createLogger(env.LOG_LEVEL)

  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'Unhandled rejection')
    process.exit(1)
  })

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception')
    process.exit(1)
  })

  const pool = createPool(env.DATABASE_URL, {
    max: env.DB_POOL_MAX,
    onError: (err) => logger.warn({ err }, 'Idle database connection failed'),
  })
  const db = createDatabase(pool)

  const nextApp = next({ dev: env.NODE_ENV !== NodeEnv.Production })

  await nextApp.prepare()
  const handleNext = nextApp.getRequestHandler()
  const nextHandler: RequestHandler = (req, res) => handleNext(req, res)

  const wiring = await createServerWiring({
    db,
    logger,
    auth: { sessionSecret: env.SESSION_SECRET, secureCookie: env.NODE_ENV === NodeEnv.Production },
  })

  const app = createApp(wiring.services, nextHandler)

  const server = http.createServer(app)

  wiring.start()
  server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'Server listening'))

  let shuttingDown = false

  const shutdown = (signal: string): void => {
    if (shuttingDown) return
    shuttingDown = true
    logger.info({ signal }, 'Shutting down')
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref()

    server.close(() => {
      void (async (): Promise<void> => {
        await wiring.stop()
        await nextApp.close()
        await db.destroy()
        process.exit(0)
      })()
    })
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

main().catch((err: unknown) => {
  process.stderr.write(`Startup failed: ${String(err)}\n`)
  process.exit(1)
})
