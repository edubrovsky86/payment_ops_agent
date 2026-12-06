import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'

import { createApp } from '../../createApp'
import { CASE_ID, caseDetail, mockAppServices, sessionCookie } from '../../__tests__/mockAppServices'
import { ConflictError, ForbiddenError, NotFoundError } from '../../../../contract/errors/app.errors'
import { Role } from '../../../../contract/auth/session.types'
import { MAX_REVIEW_NOTE_LENGTH } from '../../../../contract/api/caseActionApi.types'
import { ProposalStatus } from '../../../../contract/gateway/proposal.types'
import { ProposalChangedError } from '../../../gateway/proposals/openProposal.errors'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}
const ADA = { role: 'ops', displayName: 'Ada' }
const KEY = { idempotencyKey: 'k-1' }
const PROPOSAL_ID = 'proposal-1'
const SHOWN = { ...KEY, proposalId: PROPOSAL_ID }
const TOO_LONG_NOTE = MAX_REVIEW_NOTE_LENGTH + 1
const RETURN_PROPOSAL = {
  action: 'return_to_sender',
  params: {},
  confidence: 'high',
  reasoning: 'The account is closed',
  evidenceRefs: [],
}

function api(services = mockAppServices()): ReturnType<typeof request> {
  return request(createApp(services, nextHandler))
}

describe('/api/cases', () => {
  describe('GET /', () => {
    it('lists the cases with amounts as strings and passes the filters and the session', async () => {
      const services = mockAppServices()

      const res = await api(services).get('/api/cases?status=needs_review&rail=sepa').set('cookie', sessionCookie())

      expect({
        status: res.status,
        first: res.body.cases[0].amount,
        hidden: res.body.hiddenComplianceCount,
      }).toStrictEqual({ status: 200, first: '10000', hidden: 0 })

      expect(services.cases.list).toHaveBeenCalledWith({ status: 'needs_review', rail: 'sepa' }, ADA)
    })

    it('answers 400 for an unknown status', async () => {
      const res = await api().get('/api/cases?status=done').set('cookie', sessionCookie())

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 400, code: 'validation_error' })
    })
  })

  describe('GET /:id', () => {
    it('returns the case detail', async () => {
      const services = mockAppServices()

      const res = await api(services).get(`/api/cases/${CASE_ID}`).set('cookie', sessionCookie())

      expect({ status: res.status, id: res.body.summary.id }).toStrictEqual({ status: 200, id: CASE_ID })
      expect(services.cases.detail).toHaveBeenCalledWith(CASE_ID, ADA)
    })

    it('answers 404 when the service does not find the case for this role', async () => {
      const services = mockAppServices()

      vi.mocked(services.cases.detail).mockRejectedValue(new NotFoundError('Case not found'))

      const res = await api(services).get(`/api/cases/${CASE_ID}`).set('cookie', sessionCookie())

      expect(res.status).toBe(404)
    })
  })

  describe('POST /:id/approve', () => {
    it('approves the shown proposal as the signed-in reviewer and returns the case', async () => {
      const services = mockAppServices()

      const res = await api(services)
        .post(`/api/cases/${CASE_ID}/approve`)
        .set('cookie', sessionCookie(Role.Compliance, 'Dana'))
        .send(SHOWN)

      expect({ status: res.status, id: res.body.summary.id }).toStrictEqual({
        status: 200,
        id: caseDetail().summary.id,
      })

      expect(services.caseActions.approve).toHaveBeenCalledWith(
        CASE_ID,
        { role: 'compliance', displayName: 'Dana' },
        { proposalId: PROPOSAL_ID },
      )
    })

    it('passes the trimmed note', async () => {
      const services = mockAppServices()

      await api(services)
        .post(`/api/cases/${CASE_ID}/approve`)
        .set('cookie', sessionCookie())
        .send({ ...SHOWN, note: '  Checked the IBAN  ' })

      expect(services.caseActions.approve).toHaveBeenCalledWith(CASE_ID, ADA, {
        proposalId: PROPOSAL_ID,
        note: 'Checked the IBAN',
      })
    })

    it.each([[{}], [{ ...KEY }], [{ proposalId: PROPOSAL_ID }], [{ ...SHOWN, note: 'x'.repeat(TOO_LONG_NOTE) }]])(
      'answers 400 without an idempotency key or proposal id, or with a note too long: %j',
      async (body) => {
        const res = await api().post(`/api/cases/${CASE_ID}/approve`).set('cookie', sessionCookie()).send(body)

        expect(res.status).toBe(400)
      },
    )

    it.each([
      [new ForbiddenError('Compliance cases are approved by the compliance role only'), 403],
      [new ConflictError('The case moved on'), 409],
      [new ProposalChangedError(ProposalStatus.Superseded), 409],
    ])('maps %s to %i', async (error, status) => {
      const services = mockAppServices()

      vi.mocked(services.caseActions.approve).mockRejectedValue(error)

      const res = await api(services).post(`/api/cases/${CASE_ID}/approve`).set('cookie', sessionCookie()).send(SHOWN)

      expect({ status: res.status, message: res.body.error.message }).toStrictEqual({ status, message: error.message })
    })
  })

  describe('POST /:id/reject', () => {
    it('rejects the shown proposal with the note', async () => {
      const services = mockAppServices()

      const res = await api(services)
        .post(`/api/cases/${CASE_ID}/reject`)
        .set('cookie', sessionCookie())
        .send({ ...SHOWN, note: '  wrong beneficiary  ' })

      expect(res.status).toBe(200)
      expect(services.caseActions.reject).toHaveBeenCalledWith(CASE_ID, ADA, {
        proposalId: PROPOSAL_ID,
        note: 'wrong beneficiary',
      })
    })

    it.each([[{ ...SHOWN }], [{ ...SHOWN, note: '   ' }], [{ ...KEY, note: 'wrong beneficiary' }]])(
      'answers 400 without a note or proposal id: %j',
      async (body) => {
        const res = await api().post(`/api/cases/${CASE_ID}/reject`).set('cookie', sessionCookie()).send(body)

        expect(res.status).toBe(400)
      },
    )
  })

  describe('POST /:id/proposals', () => {
    it('submits a human proposal', async () => {
      const services = mockAppServices()

      const res = await api(services)
        .post(`/api/cases/${CASE_ID}/proposals`)
        .set('cookie', sessionCookie())
        .send({ ...KEY, replacesProposalId: null, proposal: RETURN_PROPOSAL })

      expect(res.status).toBe(200)
      expect(services.caseActions.submitProposal).toHaveBeenCalledWith(CASE_ID, ADA, {
        proposal: RETURN_PROPOSAL,
        replacesProposalId: null,
      })
    })

    it('answers 400 for a proposal that breaks the schema', async () => {
      const res = await api()
        .post(`/api/cases/${CASE_ID}/proposals`)
        .set('cookie', sessionCookie())
        .send({ ...KEY, replacesProposalId: null, proposal: { ...RETURN_PROPOSAL, action: 'refund_everything' } })

      expect(res.status).toBe(400)
    })
  })

  describe('POST /:id/reply', () => {
    it('records the customer reply', async () => {
      const services = mockAppServices()

      const res = await api(services)
        .post(`/api/cases/${CASE_ID}/reply`)
        .set('cookie', sessionCookie())
        .send({ ...KEY, text: 'The correct IBAN is DE89 3704 0044 0532 0130 00' })

      expect(res.status).toBe(200)

      expect(services.caseActions.reply).toHaveBeenCalledWith(
        CASE_ID,
        ADA,
        'The correct IBAN is DE89 3704 0044 0532 0130 00',
      )
    })

    it('answers 400 for an empty reply', async () => {
      const res = await api()
        .post(`/api/cases/${CASE_ID}/reply`)
        .set('cookie', sessionCookie())
        .send({ ...KEY, text: ' ' })

      expect(res.status).toBe(400)
    })
  })
})
