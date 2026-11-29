import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createLogger } from '../../logger'
import { NotFoundError } from '../../errors'
import { createApp } from '../app'

import type { RequestHandler } from 'express'

const logger = createLogger('silent')
const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('createApp', () => {
  describe('routing', () => {
    it('serves /api/health', async () => {
      const res = await request(createApp({ logger }, nextHandler)).get('/api/health')

      expect({ status: res.status, body: res.body }).toStrictEqual({ status: 200, body: { status: 'ok' } })
    })

    it('hands every other path to Next', async () => {
      const res = await request(createApp({ logger }, nextHandler)).get('/cases')

      expect(res.text).toBe('next page')
    })

    it('returns a JSON 404 for unknown /api routes, not a page', async () => {
      const res = await request(createApp({ logger }, nextHandler)).get('/api/nope')

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 404, code: 'not_found' })
    })
  })

  describe('request id', () => {
    it('creates one and echoes an incoming one', async () => {
      const app = createApp({ logger }, nextHandler)

      const created = await request(app).get('/api/health')
      const echoed = await request(app).get('/api/health').set('x-request-id', 'abc')

      expect({ created: typeof created.headers['x-request-id'], echoed: echoed.headers['x-request-id'] }).toStrictEqual(
        {
          created: 'string',
          echoed: 'abc',
        },
      )
    })
  })

  describe('error handler body parsing', () => {
    it('returns 400 for malformed JSON', async () => {
      const res = await request(createApp({ logger }, nextHandler))
        .post('/api/health')
        .set('content-type', 'application/json')
        .send('{bad')

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 400, code: 'validation_error' })
    })

    it('replaces an invalid request id', async () => {
      const res = await request(createApp({ logger }, nextHandler)).get('/api/health').set('x-request-id', 'a b!')

      expect(res.headers['x-request-id']).not.toBe('a b!')
    })
  })

  describe('error handler', () => {
    it('maps unknown errors to 500 without leaking the message', async () => {
      const boom: RequestHandler = () => {
        throw new Error('secret detail')
      }
      const res = await request(createApp({ logger }, boom)).get('/page')

      expect({ status: res.status, message: res.body.error.message }).toStrictEqual({
        status: 500,
        message: 'Internal error',
      })
    })

    it('maps AppError subclasses to their status', async () => {
      const missing: RequestHandler = () => {
        throw new NotFoundError('nope')
      }
      const res = await request(createApp({ logger }, missing)).get('/page')

      expect(res.status).toBe(404)
    })
  })
})
