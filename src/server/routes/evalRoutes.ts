import express from 'express'
import { z } from 'zod'

import { evalRunSchema, evalsResponseSchema, runEvalsRequestSchema } from '../../../contract/api/evalApi'
import { parseInput } from './requestParsing'
import { requireReviewer } from '../roleAccess'
import { HttpStatus } from '../../../contract/api/httpStatus'

import type { Router } from 'express'
import type { EvalService } from '../services/evalService'

/** `GET /api/evals`: the latest stored runs. `POST /api/evals/run`: runs the scripted evals, never the real model. */
export function createEvalRoutes(evals: EvalService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/', async (_req, res) => {
    res.json(z.encode(evalsResponseSchema, await evals.latest()))
  })

  router.post('/run', async (req, res) => {
    const run = await evals.runMock(parseInput(runEvalsRequestSchema, req.body ?? {}))

    res.status(HttpStatus.Created).json(z.encode(evalRunSchema, run))
  })

  return router
}
