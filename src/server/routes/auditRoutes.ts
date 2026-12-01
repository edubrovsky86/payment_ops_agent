import express from 'express'
import { z } from 'zod'

import { auditQuerySchema, auditResponseSchema } from '../../../contract/api/auditApi'
import { parseInput, sessionOf } from './requestParsing'

import { requireReviewer } from '../roleAccess'

import type { Router } from 'express'
import type { AuditViewService } from '../services/auditViewService'

/** `GET /api/audit`: gateway decisions and case events, newest first. `ops` does not see compliance cases. */
export function createAuditRoutes(audit: AuditViewService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/', async (req, res) => {
    const query = parseInput(auditQuerySchema, req.query)

    res.json(z.encode(auditResponseSchema, await audit.list(query, sessionOf(req))))
  })

  return router
}
