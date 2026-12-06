import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'

import { ConflictError } from '../../../../contract/errors/app.errors'
import { Role } from '../../../../contract/auth/session.types'
import { createApp } from '../../create-app'
import { mockAppServices, sessionCookie } from '../../__tests__/mock-app-services'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('POST /api/demo/batch', () => {
  describe('when signed in as either role', () => {
    it.each([Role.Ops, Role.Compliance])('loads the batch for %s with the batch id the client sent', async (role) => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler))
        .post('/api/demo/batch')
        .set('cookie', sessionCookie(role))
        .send({ batchId: 'click-1' })

      expect({ status: res.status, body: res.body }).toStrictEqual({
        status: 200,
        body: { batchId: 'batch-1', paymentsCreated: 30 },
      })

      expect(services.demo.loadBatch).toHaveBeenCalledWith({ batchId: 'click-1' })
    })
  })

  describe('when the guard refuses the batch', () => {
    it('answers 409 with the message', async () => {
      const services = mockAppServices()

      vi.mocked(services.demo.loadBatch).mockRejectedValue(new ConflictError('50 cases are still new or processing'))

      const res = await request(createApp(services, nextHandler))
        .post('/api/demo/batch')
        .set('cookie', sessionCookie())
        .send({})

      expect({ status: res.status, message: res.body.error.message }).toStrictEqual({
        status: 409,
        message: '50 cases are still new or processing',
      })
    })
  })

  describe('with an invalid batch id or without a session', () => {
    it('answers 400 and 401', async () => {
      const app = createApp(mockAppServices(), nextHandler)

      const invalid = await request(app).post('/api/demo/batch').set('cookie', sessionCookie()).send({ batchId: 'a b' })
      const anonymous = await request(app).post('/api/demo/batch').send({})

      expect([invalid.status, anonymous.status]).toStrictEqual([400, 401])
    })
  })
})
