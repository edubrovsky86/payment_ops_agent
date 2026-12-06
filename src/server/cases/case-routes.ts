import express from 'express'
import { z } from 'zod'

import {
  approveRequestSchema,
  customerReplyRequestSchema,
  rejectRequestSchema,
  submitProposalRequestSchema,
} from '../../../contract/api/case-action-api.types'
import { caseDetailSchema } from '../../../contract/api/case-detail-api.types'
import { caseListQuerySchema, caseListResponseSchema } from '../../../contract/api/case-list-api.types'
import { caseIdOf, parseInput, sessionOf } from '../request-parsing'

import { requireReviewer } from '../role-access'

import type { Router } from 'express'
import type { CaseActionService } from './case-action.service'
import type { CaseQueryService } from './case-query.service'

/** What the case routes call. */
export interface CaseRouteServices {
  readonly cases: CaseQueryService
  readonly actions: CaseActionService
}

/**
 * `/api/cases`: the queue, the case detail and the reviewer's actions. A reviewer is the signed-in user. A case
 * on the compliance route does not exist for `ops`. Every action returns the case as it stands afterwards.
 */
export function createCaseRoutes(services: CaseRouteServices): Router {
  const { cases, actions } = services
  const router = express.Router()

  router.use(requireReviewer())

  router.get('/', async (req, res) => {
    const query = parseInput(caseListQuerySchema, req.query)

    res.json(z.encode(caseListResponseSchema, await cases.list(query, sessionOf(req))))
  })

  router.get('/:id', async (req, res) => {
    res.json(z.encode(caseDetailSchema, await cases.detail(caseIdOf(req), sessionOf(req))))
  })

  router.post('/:id/approve', async (req, res) => {
    const { proposalId, note } = parseInput(approveRequestSchema, req.body)
    const decision = note === undefined ? { proposalId } : { proposalId, note }

    res.json(z.encode(caseDetailSchema, await actions.approve(caseIdOf(req), sessionOf(req), decision)))
  })

  router.post('/:id/reject', async (req, res) => {
    const { proposalId, note } = parseInput(rejectRequestSchema, req.body)

    res.json(z.encode(caseDetailSchema, await actions.reject(caseIdOf(req), sessionOf(req), { proposalId, note })))
  })

  router.post('/:id/proposals', async (req, res) => {
    const body = parseInput(submitProposalRequestSchema, req.body)

    res.json(z.encode(caseDetailSchema, await actions.submitProposal(caseIdOf(req), sessionOf(req), body.proposal)))
  })

  router.post('/:id/reply', async (req, res) => {
    const body = parseInput(customerReplyRequestSchema, req.body)

    res.json(z.encode(caseDetailSchema, await actions.reply(caseIdOf(req), sessionOf(req), body.text)))
  })

  return router
}
