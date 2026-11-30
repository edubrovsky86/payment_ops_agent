import { createHmac } from 'node:crypto'

import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../createApp'
import { mockAppServices, SESSION_SECRET, sessionCookie } from '../../__tests__/mockAppServices'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

const ENDPOINTS = [
  ['get', '/api/overview'],
  ['get', '/api/cases'],
  ['get', '/api/cases/case-1'],
  ['post', '/api/cases/case-1/approve'],
  ['post', '/api/cases/case-1/reject'],
  ['post', '/api/cases/case-1/proposals'],
  ['post', '/api/cases/case-1/reply'],
  ['post', '/api/payments'],
  ['get', '/api/ledger/accounts'],
  ['get', '/api/ledger/transactions'],
  ['get', '/api/audit'],
  ['get', '/api/evals'],
  ['post', '/api/evals/run'],
] as const

describe('the /api routes', () => {
  describe('without a session', () => {
    it.each(ENDPOINTS)('%s %s answers 401', async (method, path) => {
      const res = await request(createApp(mockAppServices(), nextHandler))[method](path)

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 401, code: 'unauthorized' })
    })
  })

  describe('with a correctly signed cookie of a role that does not exist', () => {
    it('answers 401, because the session schema accepts only ops and compliance', async () => {
      const payload = Buffer.from(JSON.stringify({ role: 'admin', displayName: 'Mallory' })).toString('base64url')
      const signature = createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url')

      const res = await request(createApp(mockAppServices(), nextHandler))
        .get('/api/cases')
        .set('cookie', `session=${payload}.${signature}`)

      expect(res.status).toBe(401)
    })
  })

  describe('with a forged cookie', () => {
    it('answers 401', async () => {
      const res = await request(createApp(mockAppServices(), nextHandler))
        .get('/api/cases')
        .set('cookie', `${sessionCookie()}tampered`)

      expect(res.status).toBe(401)
    })
  })
})
