import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../create-app'
import { mockAppServices, sessionCookie } from '../../__tests__/mock-app-services'
import { Role } from '../../../../contract/auth/session.types'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('GET /api/overview', () => {
  describe('when signed in', () => {
    it('returns the overview with amounts as strings, read for the session', async () => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler))
        .get('/api/overview')
        .set('cookie', sessionCookie(Role.Compliance, 'Dana'))

      expect({ status: res.status, body: res.body }).toStrictEqual({
        status: 200,
        body: {
          suspense: [{ rail: 'sepa', currency: 'EUR', balance: '0' }],
          caseCounts: { new: 0, processing: 0, needs_review: 1, awaiting_info: 0, escalated: 0, closed: 0 },
          complianceCaseCount: 0,
        },
      })

      expect(services.overview.overview).toHaveBeenCalledWith({ role: 'compliance', displayName: 'Dana' })
    })
  })
})
