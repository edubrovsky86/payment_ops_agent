import express from 'express'
import { z } from 'zod'

import { overviewResponseSchema } from '../../../contract/api/overviewApi.types'
import { sessionOf } from '../requestParsing'

import { requireReviewer } from '../roleAccess'

import type { Router } from 'express'
import type { OverviewService } from './overview.service'

/** `GET /api/overview`: suspense balances and case counts. */
export function createOverviewRoutes(overview: OverviewService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/', async (req, res) => {
    res.json(z.encode(overviewResponseSchema, await overview.overview(sessionOf(req))))
  })

  return router
}
