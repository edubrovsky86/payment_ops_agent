import express from 'express'

import { createSessionRouter } from '../auth'
import { pageGuard, requireSession, sessionMiddleware } from '../auth'
import { NotFoundError } from '../../contract/errors/app.errors'
import { errorHandler } from './middleware/error-handler'
import { requestContext } from './middleware/request-context'
import { securityHeaders } from './middleware/security-headers'
import { createAuditRoutes } from './audit/audit-routes'
import { createCaseRoutes } from './cases/case-routes'
import { createDemoRoutes } from './demo/demo-routes'
import { createEvalRoutes } from './evals/eval-routes'
import { createLedgerRoutes } from './ledger/ledger-routes'
import { createOverviewRoutes } from './overview/overview-routes'
import { createPaymentRoutes } from './payment-routes'

import type { Express, RequestHandler, Router } from 'express'
import type { AuthConfig } from '../auth'
import type { Logger } from '../logger'
import type { PaymentService } from '../payments'
import type { AuditViewService } from './audit/audit-view.service'
import type { CaseActionService } from './cases/case-action.service'
import type { CaseQueryService } from './cases/case-query.service'
import type { DemoBatchService } from './demo/demo-batch.service'
import type { EvalService } from './evals/eval.service'
import type { LedgerReconciliationService } from './ledger/ledger-reconciliation.service'
import type { LedgerViewService } from './ledger/ledger-view.service'
import type { OverviewService } from './overview/overview.service'
import type { ReversalService } from './ledger/reversal.service'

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
