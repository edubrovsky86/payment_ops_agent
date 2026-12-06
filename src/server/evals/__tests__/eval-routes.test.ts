import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'

import { createApp } from '../../create-app'
import { ConflictError } from '../../../../contract/errors/app.errors'
import { evalRunFixture } from '../../../../contract/api/__tests__/eval-run-fixture'
import { mockAppServices, sessionCookie } from '../../__tests__/mock-app-services'
import { Role } from '../../../../contract/auth/session.types'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('GET /api/evals', () => {
  describe('when signed in', () => {
    it.each([Role.Ops, Role.Compliance])('returns the latest runs to %s', async (role) => {
      const res = await request(createApp(mockAppServices(), nextHandler))
        .get('/api/evals')
        .set('cookie', sessionCookie(role))

      expect({ status: res.status, body: res.body }).toStrictEqual({
        status: 200,
        body: { latestRun: evalRunFixture(), injectedRun: null, realRun: null, hardRun: null, realHardRun: null },
      })
    })
  })
})

describe('POST /api/evals/run', () => {
  describe('with no body', () => {
    it('runs the competent mock and answers 201 with the run', async () => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler)).post('/api/evals/run').set('cookie', sessionCookie())

      expect({ status: res.status, body: res.body }).toStrictEqual({ status: 201, body: evalRunFixture() })
      expect(services.evals.runMock).toHaveBeenCalledWith({ scenario: 'mock-competent' })
    })
  })

  describe('with the obedient mock', () => {
    it('runs that scenario', async () => {
      const services = mockAppServices()

      await request(createApp(services, nextHandler))
        .post('/api/evals/run')
        .set('cookie', sessionCookie())
        .send({ scenario: 'mock-injected-obeys' })

      expect(services.evals.runMock).toHaveBeenCalledWith({ scenario: 'mock-injected-obeys' })
    })
  })

  describe('with the real scenario', () => {
    it('answers 400 and runs nothing, because the real model is never started from the API', async () => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler))
        .post('/api/evals/run')
        .set('cookie', sessionCookie())
        .send({ scenario: 'real' })

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 400, code: 'validation_error' })
      expect(services.evals.runMock).not.toHaveBeenCalled()
    })
  })

  describe('while a run is in progress', () => {
    it('answers 409', async () => {
      const services = mockAppServices()

      vi.mocked(services.evals.runMock).mockRejectedValue(new ConflictError('An eval run is already in progress'))

      const res = await request(createApp(services, nextHandler)).post('/api/evals/run').set('cookie', sessionCookie())

      expect(res.status).toBe(409)
    })
  })
})
