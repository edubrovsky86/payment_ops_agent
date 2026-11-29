import express from 'express'

import { NotFoundError } from '../errors'
import { errorHandler } from './middleware/error-handler'
import { requestContext } from './middleware/request-context'

import type { Express, RequestHandler, Router } from 'express'
import type { Logger } from '../logger'

/** Everything the app needs from the outside. Tests pass mocks. */
export interface AppServices {
  readonly logger: Logger
}

/**
 * Builds the Express app. Order matters: request context first, then `/api`, then Next.js for everything else,
 * then the error handler.
 * @param nextHandler - Next.js request handler, or a dummy in tests
 */
export function createApp(services: AppServices, nextHandler: RequestHandler): Express {
  const app = express()
  app.disable('x-powered-by')
  app.use(requestContext(services.logger))
  app.use('/api', createApiRouter())
  app.use(nextHandler)
  app.use(errorHandler)
  return app
}

function createApiRouter(): Router {
  const router = express.Router()
  router.use(express.json())
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })
  router.use((req) => {
    throw new NotFoundError(`No route for ${req.method} ${req.originalUrl}`)
  })
  return router
}
