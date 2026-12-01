import express from 'express'
import { z } from 'zod'

import { caseIdSchema } from '../../../contract/ids/entityIds'
import { accountsResponseSchema, transactionsResponseSchema } from '../../../contract/api/ledgerApi'
import { parseInput, sessionOf } from './requestParsing'

import { requireReviewer } from '../roleAccess'

import type { Router } from 'express'
import type { LedgerViewService } from '../services/ledgerViewService'

const transactionsQuerySchema = z.object({ caseId: caseIdSchema.optional() })

/** `/api/ledger`: accounts with balances and transactions with their entries (`?caseId=` for one case). */
export function createLedgerRoutes(ledger: LedgerViewService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/accounts', async (_req, res) => {
    res.json(z.encode(accountsResponseSchema, await ledger.accounts()))
  })

  router.get('/transactions', async (req, res) => {
    const query = parseInput(transactionsQuerySchema, req.query)
    const filter = query.caseId === undefined ? {} : { caseId: query.caseId }

    res.json(z.encode(transactionsResponseSchema, await ledger.transactions(filter, sessionOf(req))))
  })

  return router
}
