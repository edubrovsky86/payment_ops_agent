import express from 'express'
import { z } from 'zod'

import { caseIdSchema } from '../../../contract/ids/entityIds'
import {
  accountsResponseSchema,
  reconciliationResponseSchema,
  suspenseAgingResponseSchema,
  transactionsResponseSchema,
} from '../../../contract/api/ledgerApi'
import { parseInput, sessionOf } from './requestParsing'

import { requireReviewer } from '../roleAccess'

import type { Router } from 'express'
import type { LedgerReconciliationService } from '../services/ledgerReconciliationService'
import type { LedgerViewService } from '../services/ledgerViewService'

const transactionsQuerySchema = z.object({ caseId: caseIdSchema.optional() })

/** The services behind `/api/ledger`. */
export interface LedgerRouteServices {
  readonly view: LedgerViewService
  readonly reconciliation: LedgerReconciliationService
}

/**
 * `/api/ledger`: accounts with balances, transactions with their entries (`?caseId=` for one case), open suspense by
 * age and the settlement reconciliation check.
 */
export function createLedgerRoutes(services: LedgerRouteServices): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/accounts', async (_req, res) => {
    res.json(z.encode(accountsResponseSchema, await services.view.accounts()))
  })

  router.get('/transactions', async (req, res) => {
    const query = parseInput(transactionsQuerySchema, req.query)
    const filter = query.caseId === undefined ? {} : { caseId: query.caseId }

    res.json(z.encode(transactionsResponseSchema, await services.view.transactions(filter, sessionOf(req))))
  })

  router.get('/suspense-aging', async (_req, res) => {
    res.json(z.encode(suspenseAgingResponseSchema, await services.reconciliation.suspenseAging()))
  })

  router.get('/reconciliation', async (_req, res) => {
    res.json(z.encode(reconciliationResponseSchema, await services.reconciliation.reconciliation()))
  })

  return router
}
