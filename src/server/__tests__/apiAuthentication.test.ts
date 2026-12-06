import { createHmac } from 'node:crypto'

import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp, protectedRouters } from '../createApp'
import { mockAppServices, SESSION_SECRET, sessionCookie } from './mockAppServices'

import type { RequestHandler } from 'express'

/** Every route behind the session check, as `[method, path]`, with each path parameter filled in. */
function protectedEndpoints(): [string, string][] {
  return protectedRouters(mockAppServices()).flatMap(([mount, routes]) =>
    routes.stack.flatMap((layer) => {
      // A nested router would hide its routes from this walk: mount it in `protectedRouters` instead.
      if (layer.route === undefined && 'stack' in layer.handle) throw new Error(`Nested router under ${mount}`)
      if (layer.route === undefined) return []

      const path = `/api${mount}${layer.route.path}`.replaceAll(/:\w+/g, 'x')

      return [...new Set(layer.route.stack.map((handler) => handler.method))].map((method): [string, string] => [
        method,
        path,
      ])
    }),
  )
}

const ENDPOINTS = protectedEndpoints()

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('the /api routes', () => {
  describe('without a session', () => {
    it('finds the routes from the routers, not from a list', () => {
      expect(ENDPOINTS).toEqual(
        expect.arrayContaining([
          ['post', '/api/cases/x/approve'],
          ['get', '/api/ledger/suspense-aging'],
          ['get', '/api/ledger/reconciliation'],
          ['post', '/api/ledger/reversals/x/approve'],
          ['post', '/api/demo/batch'],
        ]),
      )
    })

    it.each(ENDPOINTS)('%s %s answers 401', async (method, path) => {
      const res = await request(createApp(mockAppServices(), nextHandler))[method as 'get' | 'post'](path)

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
