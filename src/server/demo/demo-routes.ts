import express from 'express'
import { z } from 'zod'

import { loadDemoBatchRequestSchema, loadDemoBatchResponseSchema } from '../../../contract/api/demo-api.types'
import { parseInput } from '../request-parsing'
import { requireReviewer } from '../role-access'

import type { Router } from 'express'
import type { DemoBatchService } from './demo-batch.service'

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
