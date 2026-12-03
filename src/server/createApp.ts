import express from 'express'

import { createSessionRouter } from '../auth/sessionRouter'
import { pageGuard, requireSession, sessionMiddleware } from '../auth/authMiddleware'
import { NotFoundError } from '../../contract/errors/appErrors'
import { errorHandler } from './middleware/errorHandler'
import { requestContext } from './middleware/requestContext'
import { securityHeaders } from './middleware/securityHeaders'
import { createAuditRoutes } from './audit/auditRoutes'
import { createCaseRoutes } from './cases/caseRoutes'
import { createDemoRoutes } from './demo/demoRoutes'
import { createEvalRoutes } from './evals/evalRoutes'
import { createLedgerRoutes } from './ledger/ledgerRoutes'
import { createOverviewRoutes } from './overview/overviewRoutes'
import { createPaymentRoutes } from './paymentRoutes'

import type { Express, RequestHandler, Router } from 'express'
import type { AuthConfig } from '../auth/sessionCookie'
import type { Logger } from '../logger/logger'
import type { PaymentService } from '../payments/creation/paymentService'
import type { AuditViewService } from './audit/auditViewService'
import type { CaseActionService } from './cases/caseActionService'
import type { CaseQueryService } from './cases/caseQueryService'
import type { DemoBatchService } from './demo/demoBatchService'
import type { EvalService } from './evals/evalService'
import type { LedgerReconciliationService } from './ledger/ledgerReconciliationService'
import type { LedgerViewService } from './ledger/ledgerViewService'
import type { OverviewService } from './overview/overviewService'
import type { ReversalService } from './ledger/reversalService'

/** Everything the app needs from the outside. Route tests pass `vi.fn` mocks of the services (`mockAppServices`). */
export interface AppServices {
  readonly logger: Logger
  readonly auth: AuthConfig
  readonly overview: OverviewService
  readonly cases: CaseQueryService
  readonly caseActions: CaseActionService
  readonly payments: PaymentService
  readonly ledger: LedgerViewService
  readonly reconciliation: LedgerReconciliationService
  readonly reversals: ReversalService
  readonly audit: AuditViewService
  readonly demo: DemoBatchService
  readonly evals: EvalService
  /** Resolves when the process can serve requests (the database answers), else throws `ServiceUnavailableError`. */
  readonly checkReady: () => Promise<void>
}

function createApiRouter(services: AppServices): Router {
  const router = express.Router()

  router.use(express.json())

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  router.get('/ready', async (_req, res) => {
    await services.checkReady()
    res.json({ status: 'ok' })
  })

  router.use('/session', createSessionRouter(services.auth))
  router.use(requireSession())
  router.use('/overview', createOverviewRoutes(services.overview))
  router.use('/cases', createCaseRoutes({ cases: services.cases, actions: services.caseActions }))
  router.use('/payments', createPaymentRoutes(services.payments))
  router.use(
    '/ledger',
    createLedgerRoutes({
      view: services.ledger,
      reconciliation: services.reconciliation,
      reversals: services.reversals,
    }),
  )
  router.use('/audit', createAuditRoutes(services.audit))
  router.use('/demo', createDemoRoutes(services.demo))
  router.use('/evals', createEvalRoutes(services.evals))

  router.use((req) => {
    throw new NotFoundError(`No route for ${req.method} ${req.originalUrl}`)
  })

  return router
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
