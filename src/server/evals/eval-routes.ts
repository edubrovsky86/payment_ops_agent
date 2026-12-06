import express from 'express'
import { z } from 'zod'

import { evalRunSchema, evalsResponseSchema, runEvalsRequestSchema } from '../../../contract/api/eval-api'
import { parseInput } from '../request-parsing'
import { requireReviewer } from '../role-access'
import { HttpStatus } from '../../../contract/api/http-status.consts'

import type { Router } from 'express'
import type { EvalService } from './eval.service'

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
