import express from 'express'
import { z } from 'zod'

import { caseIdSchema } from '../../types/entityIds'
import { accountsResponseSchema, transactionsResponseSchema } from '../../types/ledgerApi'
import { parseInput } from './requestParsing'

import type { Router } from 'express'
import type { LedgerViews } from '../services/ledgerViewService'

const transactionsQuerySchema = z.object({ caseId: caseIdSchema.optional() })

/** `/api/ledger`: accounts with balances and transactions with their entries (`?caseId=` for one case). */
export function createLedgerRoutes(ledger: LedgerViews): Router {
  const router = express.Router()
  router.get('/accounts', async (_req, res) => {
    res.json(z.encode(accountsResponseSchema, await ledger.accounts()))
  })
  router.get('/transactions', async (req, res) => {
    const query = parseInput(transactionsQuerySchema, req.query)
    const filter = query.caseId === undefined ? {} : { caseId: query.caseId }
    res.json(z.encode(transactionsResponseSchema, await ledger.transactions(filter)))
  })
  return router
}
