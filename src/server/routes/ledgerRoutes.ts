import express from 'express'
import { z } from 'zod'

import { caseIdSchema, reversalRequestIdSchema } from '../../../contract/ids/entityIds'
import {
  accountsResponseSchema,
  reconciliationResponseSchema,
  suspenseAgingResponseSchema,
  transactionsResponseSchema,
} from '../../../contract/api/ledgerApi'
import {
  approveReversalRequestSchema,
  rejectReversalRequestSchema,
  requestReversalRequestSchema,
  reversalRequestViewSchema,
  reversalRequestsResponseSchema,
} from '../../../contract/api/reversalApi'
import { parseInput, sessionOf } from './requestParsing'

import { requireReviewer } from '../roleAccess'

import type { Request, Router } from 'express'
import type { ReversalRequestId } from '../../../contract/ids/entityIds'
import type { LedgerReconciliationService } from '../services/ledgerReconciliationService'
import type { LedgerViewService } from '../services/ledgerViewService'
import type { ReversalService } from '../services/reversalService'

const transactionsQuerySchema = z.object({
  caseId: caseIdSchema.optional(),
  page: z.coerce.number().int().positive().optional(),
})

/** The services behind `/api/ledger`. */
export interface LedgerRouteServices {
  readonly view: LedgerViewService
  readonly reconciliation: LedgerReconciliationService
  readonly reversals: ReversalService
}

/**
 * `/api/ledger`: accounts with balances, transactions with their entries (`?caseId=` for one case), open suspense by
 * age, the settlement reconciliation check, and reversal requests (open ones listed; request, approve and reject, each
 * answering with the request as it stands).
 */
export function createLedgerRoutes(services: LedgerRouteServices): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/accounts', async (_req, res) => {
    res.json(z.encode(accountsResponseSchema, await services.view.accounts()))
  })

  router.get('/transactions', async (req, res) => {
    const query = parseInput(transactionsQuerySchema, req.query)
    const filter = {
      ...(query.caseId === undefined ? {} : { caseId: query.caseId }),
      ...(query.page === undefined ? {} : { page: query.page }),
    }

    res.json(z.encode(transactionsResponseSchema, await services.view.transactions(filter, sessionOf(req))))
  })

  router.get('/suspense-aging', async (_req, res) => {
    res.json(z.encode(suspenseAgingResponseSchema, await services.reconciliation.suspenseAging()))
  })

  router.get('/reconciliation', async (_req, res) => {
    res.json(z.encode(reconciliationResponseSchema, await services.reconciliation.reconciliation()))
  })

  router.get('/reversals', async (req, res) => {
    res.json(z.encode(reversalRequestsResponseSchema, await services.reversals.list(sessionOf(req))))
  })

  router.post('/reversals', async (req, res) => {
    const body = parseInput(requestReversalRequestSchema, req.body)

    res.json(z.encode(reversalRequestViewSchema, await services.reversals.request(sessionOf(req), body)))
  })

  router.post('/reversals/:id/approve', async (req, res) => {
    const { note } = parseInput(approveReversalRequestSchema, req.body)
    const view = await services.reversals.approve(reversalIdOf(req), sessionOf(req), note === undefined ? {} : { note })

    res.json(z.encode(reversalRequestViewSchema, view))
  })

  router.post('/reversals/:id/reject', async (req, res) => {
    const { note } = parseInput(rejectReversalRequestSchema, req.body)

    res.json(
      z.encode(reversalRequestViewSchema, await services.reversals.reject(reversalIdOf(req), sessionOf(req), { note })),
    )
  })

  return router
}

function reversalIdOf(req: Request): ReversalRequestId {
  return parseInput(reversalRequestIdSchema, req.params['id'])
}
