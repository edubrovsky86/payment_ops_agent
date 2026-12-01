import express from 'express'
import { z } from 'zod'

import { loadDemoBatchRequestSchema, loadDemoBatchResponseSchema } from '../../../contract/api/demoApi'
import { parseInput } from './requestParsing'
import { requireReviewer } from '../roleAccess'

import type { Router } from 'express'
import type { DemoBatchService } from '../services/demoBatchService'

/** `POST /api/demo/batch`: adds the demo payments. Answers 409 while too many cases are `new` or `processing`. */
export function createDemoRoutes(demo: DemoBatchService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.post('/batch', async (req, res) => {
    const body = parseInput(loadDemoBatchRequestSchema, req.body)

    res.json(z.encode(loadDemoBatchResponseSchema, await demo.loadBatch(body)))
  })

  return router
}
