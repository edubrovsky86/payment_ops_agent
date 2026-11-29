import { z } from 'zod'

import {
  ApprovalDecision,
  approveRequestSchema,
  caseDetailSchema,
  caseListQuerySchema,
  caseListResponseSchema,
  CaseStatus,
  loginRequestSchema,
  ProposalStatus,
  rejectRequestSchema,
  sessionSchema,
  type CaseDetail,
  type CaseSummary,
} from '../../src/types'
import type { FetchLike } from './apiClient'
import { FIXTURE_HIDDEN_COMPLIANCE_COUNT, FIXTURE_SESSION, fixtureCaseDetails } from './fixtureData'

/*
 * A `fetch` that answers `/api` calls from fixture data, with responses encoded to the wire format so the
 * client parses them exactly as it parses real ones. Test-only, removed in T4.1.
 */

const STATUS_OK = 200
const STATUS_BAD_REQUEST = 400
const STATUS_NOT_FOUND = 404
const FIXTURE_ORIGIN = 'http://fixture.invalid'
const CASE_PATH = /^\/api\/cases\/([^/]+)(?:\/(approve|reject))?$/

/** Answers `/api` requests from fixtures. */
export const fixtureFetch: FetchLike = (url, init) => {
  return Promise.resolve(answer(url, init))
}

function answer(url: string, init: RequestInit): Response {
  const { pathname, searchParams } = new URL(url, FIXTURE_ORIGIN)
  const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined
  const method = init.method ?? 'GET'

  if (pathname === '/api/session') return answerSession(method, body)
  if (pathname === '/api/cases') return answerList(searchParams)
  const match = CASE_PATH.exec(pathname)
  if (match) return answerCase({ id: decodeURIComponent(match[1] ?? ''), action: match[2], body })
  return errorResponse(STATUS_NOT_FOUND, 'not_found', 'No such route')
}

function answerSession(method: string, body: unknown): Response {
  if (method === 'GET') return jsonResponse(sessionSchema, FIXTURE_SESSION)
  const login = loginRequestSchema.safeParse(body)
  if (!login.success) return errorResponse(STATUS_BAD_REQUEST, 'validation_error', 'Invalid login')
  return jsonResponse(sessionSchema, login.data)
}

function answerList(searchParams: URLSearchParams): Response {
  const query = caseListQuerySchema.safeParse(Object.fromEntries(searchParams))
  if (!query.success) return errorResponse(STATUS_BAD_REQUEST, 'validation_error', 'Invalid filter')
  const { status, rail, route } = query.data
  const cases: CaseSummary[] = fixtureCaseDetails
    .map((detail) => detail.summary)
    .filter(
      (row) => (!status || row.status === status) && (!rail || row.rail === rail) && (!route || row.route === route),
    )
  return jsonResponse(caseListResponseSchema, { cases, hiddenComplianceCount: FIXTURE_HIDDEN_COMPLIANCE_COUNT })
}

interface CaseRequest {
  readonly id: string
  readonly action: string | undefined
  readonly body: unknown
}

function answerCase(request: CaseRequest): Response {
  const detail = fixtureCaseDetails.find((candidate) => candidate.summary.id === request.id)
  if (!detail) return errorResponse(STATUS_NOT_FOUND, 'not_found', 'No such case')
  if (request.action === undefined) return jsonResponse(caseDetailSchema, detail)

  const isApprove = request.action === ApprovalDecision.Approve
  const valid = (isApprove ? approveRequestSchema : rejectRequestSchema).safeParse(request.body)
  if (!valid.success) return errorResponse(STATUS_BAD_REQUEST, 'validation_error', 'Invalid decision')
  return jsonResponse(caseDetailSchema, decide(detail, isApprove))
}

function decide(detail: CaseDetail, approved: boolean): CaseDetail {
  const status = approved ? CaseStatus.Closed : CaseStatus.Escalated
  const proposal = detail.proposal
    ? { ...detail.proposal, status: approved ? ProposalStatus.Approved : ProposalStatus.Rejected }
    : null
  return { ...detail, summary: { ...detail.summary, status }, proposal }
}

function jsonResponse<T>(schema: z.ZodType<T>, value: T): Response {
  return new Response(JSON.stringify(z.encode(schema, value)), {
    status: STATUS_OK,
    headers: { 'content-type': 'application/json' },
  })
}

function errorResponse(status: number, code: string, message: string): Response {
  return new Response(JSON.stringify({ error: { code, message } }), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}
