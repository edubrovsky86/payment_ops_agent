import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../createApp'
import { mockAppServices, sessionCookie } from '../../__tests__/mockAppServices'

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
] as const

describe('the /api routes', () => {
  describe('without a session', () => {
    it.each(ENDPOINTS)('%s %s answers 401', async (method, path) => {
      const res = await request(createApp(mockAppServices(), nextHandler))[method](path)

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 401, code: 'unauthorized' })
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
