import express from 'express'

import { createSessionRouter, pageGuard, requireSession, sessionMiddleware } from '../auth'
import { NotFoundError } from '../errors'
import { errorHandler } from './middleware/errorHandler'
import { requestContext } from './middleware/requestContext'
import { securityHeaders } from './middleware/securityHeaders'
import { createAuditRoutes } from './routes/auditRoutes'
import { createCaseRoutes } from './routes/caseRoutes'
import { createDemoRoutes } from './routes/demoRoutes'
import { createEvalRoutes } from './routes/evalRoutes'
import { createLedgerRoutes } from './routes/ledgerRoutes'
import { createOverviewRoutes } from './routes/overviewRoutes'
import { createPaymentRoutes } from './routes/paymentRoutes'

import type { Express, RequestHandler, Router } from 'express'
import type { AuthConfig } from '../auth'
import type { Logger } from '../logger'
import type { PaymentCreator } from '../payments/paymentCreator'
import type { AuditViews } from './services/auditViewService'
import type { CaseActions } from './services/caseActionService'
import type { CaseReader } from './services/caseQueryService'
import type { DemoBatchLoader } from './services/demoBatchService'
import type { EvalViews } from './services/evalViews'
import type { LedgerViews } from './services/ledgerViewService'
import type { OverviewReader } from './services/overviewService'

/** Everything the app needs from the outside. Tests pass mocks. */
export interface AppServices {
  readonly logger: Logger
  readonly auth: AuthConfig
  readonly overview: OverviewReader
  readonly cases: CaseReader
  readonly caseActions: CaseActions
  readonly payments: PaymentCreator
  readonly ledger: LedgerViews
  readonly audit: AuditViews
  readonly demo: DemoBatchLoader
  readonly evals: EvalViews
}

/**
 * Builds the Express app. Order matters: request context, security headers (HSTS follows `auth.secureCookie`, which is on in production), session, page guard, then `/api`, then Next.js for everything else,
 * then the error handler.
 * @param nextHandler - Next.js request handler, or a dummy in tests
 */
export function createApp(services: AppServices, nextHandler: RequestHandler): Express {
  const app = express()

  app.disable('x-powered-by')
  app.set('case sensitive routing', true)
  app.use(requestContext(services.logger))
  app.use(securityHeaders({ hsts: services.auth.secureCookie }))
  app.use(sessionMiddleware(services.auth.sessionSecret))
  app.use(pageGuard())
  app.use('/api', createApiRouter(services))
  app.use(nextHandler)
  app.use(errorHandler)

  return app
}

function createApiRouter(services: AppServices): Router {
  const router = express.Router()

  router.use(express.json())

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  router.use('/session', createSessionRouter(services.auth))
  router.use(requireSession())
  router.use('/overview', createOverviewRoutes(services.overview))
  router.use('/cases', createCaseRoutes({ cases: services.cases, actions: services.caseActions }))
  router.use('/payments', createPaymentRoutes(services.payments))
  router.use('/ledger', createLedgerRoutes(services.ledger))
  router.use('/audit', createAuditRoutes(services.audit))
  router.use('/demo', createDemoRoutes(services.demo))
  router.use('/evals', createEvalRoutes(services.evals))

  router.use((req) => {
    throw new NotFoundError(`No route for ${req.method} ${req.originalUrl}`)
  })

  return router
}
