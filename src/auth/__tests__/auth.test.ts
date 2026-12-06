import { createHmac } from 'node:crypto'

import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../server/create-app'
import { mockAppServices } from '../../server/__tests__/mock-app-services'
import { errorHandler } from '../../server/middleware/error-handler'
import { requestContext } from '../../server/middleware/request-context'
import { createLogger } from '../../logger/logger'
import { requireRole } from '../auth-middleware/auth-middleware'
import { sessionMiddleware } from '../auth-middleware/session-middleware'
import { SESSION_COOKIE_NAME, signSession, verifySession } from '../session-cookie'

import type { Express, RequestHandler } from 'express'

const secret = 'a-test-secret-of-at-least-32-characters'

const ada = { role: 'ops', displayName: 'Ada' } as const

const logger = createLogger('silent')
const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}
const validCookie = `${SESSION_COOKIE_NAME}=${signSession(ada, secret)}`

function buildApp(secureCookie = false): ReturnType<typeof createApp> {
  return createApp(mockAppServices({ logger, auth: { sessionSecret: secret, secureCookie } }), nextHandler)
}

/** An app with one compliance-only route, to test `requireRole` behind the session middleware. */
function buildAppWithGuardedRoute(): Express {
  const app = express()

  app.use(requestContext(logger))
  app.use(sessionMiddleware(secret))

  app.get('/guarded', requireRole('compliance'), (_req, res) => {
    res.json({ ok: true })
  })

  app.use(errorHandler)

  return app
}

function tamper(cookie: string, change: (payload: string, signature: string) => string): string {
  const [payload = '', signature = ''] = cookie.slice(SESSION_COOKIE_NAME.length + 1).split('.')

  return `${SESSION_COOKIE_NAME}=${change(payload, signature)}`
}

const alteredRolePayload = Buffer.from(JSON.stringify({ role: 'compliance', displayName: 'Ada' })).toString('base64url')

describe('session cookie', () => {
  describe('verifySession', () => {
    it('round-trips a signed session', () => {
      expect(verifySession(signSession(ada, secret), secret)).toStrictEqual(ada)
    })

    it.each([
      ['another secret', signSession(ada, 'another-secret-of-at-least-32-chars!')],
      ['no separator', 'nodot'],
      ['too many parts', `${signSession(ada, secret)}.extra`],
      ['empty value', ''],
    ])('rejects %s', (_name, value) => {
      expect(verifySession(value, secret)).toBeUndefined()
    })

    it.each([
      ['non-JSON payload', 'not json'],
      ['unknown role', JSON.stringify({ role: 'admin', displayName: 'Ada' })],
      ['missing displayName', JSON.stringify({ role: 'ops' })],
    ])('rejects a validly signed %s', (_name, json) => {
      const payload = Buffer.from(json).toString('base64url')
      const signature = createHmac('sha256', secret).update(payload).digest('base64url')

      expect(verifySession(`${payload}.${signature}`, secret)).toBeUndefined()
    })
  })
})

describe('auth middleware', () => {
  describe('without a valid cookie', () => {
    const cookies = [
      ['missing', undefined],
      ['truncated signature', tamper(validCookie, (p, s) => `${p}.${s.slice(0, -4)}`)],
      ['empty signature', tamper(validCookie, (p) => `${p}.`)],
      ['altered role', tamper(validCookie, (_p, s) => `${alteredRolePayload}.${s}`)],
      ['garbage', `${SESSION_COOKIE_NAME}=garbage`],
    ] as const

    it.each(cookies)('answers /api with 401 when the cookie is %s', async (_name, cookie) => {
      const req = request(buildApp()).get('/api/session')
      const res = await (cookie === undefined ? req : req.set('cookie', cookie))

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 401, code: 'unauthorized' })
    })

    it.each(cookies)('redirects pages to /login when the cookie is %s', async (_name, cookie) => {
      const req = request(buildApp()).get('/cases')
      const res = await (cookie === undefined ? req : req.set('cookie', cookie))

      expect({ status: res.status, location: res.headers.location }).toStrictEqual({ status: 302, location: '/login' })
    })
  })

  describe('path handling', () => {
    it('sets req.session on /api paths that look like files', async () => {
      const app = express()

      app.use(sessionMiddleware(secret))

      app.get('/api/x.json', (req, res) => {
        res.json(req.session)
      })

      const res = await request(app).get('/api/x.json').set('cookie', validCookie)

      expect(res.body).toStrictEqual(ada)
    })

    it('redirects dynamic page routes that look like files', async () => {
      const res = await request(buildApp()).get('/cases/x.css')

      expect({ status: res.status, location: res.headers.location }).toStrictEqual({ status: 302, location: '/login' })
    })

    it('answers unknown /api routes with 401 without a cookie and 404 with one', async () => {
      const app = buildApp()

      const anonymous = await request(app).get('/api/nope')
      const signedIn = await request(app).get('/api/nope').set('cookie', validCookie)

      expect({ anonymous: anonymous.status, signedIn: signedIn.status }).toStrictEqual({
        anonymous: 401,
        signedIn: 404,
      })
    })
  })

  describe('public paths', () => {
    it('serves /login, /api/health and static files without a session', async () => {
      const app = buildApp()

      const statuses = await Promise.all(
        ['/login', '/api/health', '/_next/static/app.js', '/favicon.ico'].map(
          async (p) => (await request(app).get(p)).status,
        ),
      )

      expect(statuses).toStrictEqual([200, 200, 200, 200])
    })
  })

  describe('with a valid cookie', () => {
    it('passes pages and returns the session', async () => {
      const app = buildApp()

      const page = await request(app).get('/cases').set('cookie', validCookie)
      const session = await request(app).get('/api/session').set('cookie', validCookie)

      expect({ page: page.text, session: session.body }).toStrictEqual({ page: 'next page', session: ada })
    })
  })

  describe('requireRole', () => {
    it('answers 403 for the wrong role, 401 without session, and passes the right role', async () => {
      const app = buildAppWithGuardedRoute()
      const complianceCookie = `${SESSION_COOKIE_NAME}=${signSession({ role: 'compliance', displayName: 'Cy' }, secret)}`

      const wrong = await request(app).get('/guarded').set('cookie', validCookie)
      const none = await request(app).get('/guarded')
      const right = await request(app).get('/guarded').set('cookie', complianceCookie)

      expect({
        wrong: wrong.status,
        wrongCode: wrong.body.error.code,
        none: none.status,
        right: right.status,
      }).toStrictEqual({ wrong: 403, wrongCode: 'forbidden', none: 401, right: 200 })
    })
  })
})

describe('session routes', () => {
  describe('POST /api/session', () => {
    it('sets an httpOnly, SameSite=Lax signed cookie and returns the trimmed session', async () => {
      const res = await request(buildApp()).post('/api/session').send({ role: 'compliance', displayName: '  Cy  ' })
      const setCookie = String(res.headers['set-cookie'])

      expect({ status: res.status, body: res.body }).toStrictEqual({
        status: 200,
        body: { role: 'compliance', displayName: 'Cy' },
      })

      expect(setCookie).toMatch(/^session=[\w-]+\.[\w-]+;/)
      expect(setCookie).toContain('HttpOnly')
      expect(setCookie).toContain('SameSite=Lax')
      expect(setCookie).not.toContain('Secure')
    })

    it('marks the cookie Secure when configured', async () => {
      const res = await request(buildApp(true)).post('/api/session').send(ada)

      expect(String(res.headers['set-cookie'])).toContain('Secure')
    })

    it.each([
      ['unknown role', { role: 'admin', displayName: 'Ada' }],
      ['blank name', { role: 'ops', displayName: '   ' }],
      ['too long name', { role: 'ops', displayName: 'a'.repeat(61) }],
      ['missing name', { role: 'ops' }],
    ])('rejects %s with 400', async (_name, body) => {
      const res = await request(buildApp()).post('/api/session').send(body)

      expect({ status: res.status, cookie: res.headers['set-cookie'] }).toStrictEqual({
        status: 400,
        cookie: undefined,
      })
    })

    it('issues a cookie that the session endpoint accepts', async () => {
      const app = buildApp()
      const login = await request(app).post('/api/session').send(ada)
      const cookie = String(login.headers['set-cookie']).split(';')[0] ?? ''

      const res = await request(app).get('/api/session').set('cookie', cookie)

      expect(res.body).toStrictEqual(ada)
    })
  })

  describe('DELETE /api/session', () => {
    it('clears the cookie', async () => {
      const res = await request(buildApp()).delete('/api/session').set('cookie', validCookie)

      expect({ status: res.status, cleared: String(res.headers['set-cookie']) }).toStrictEqual({
        status: 204,
        cleared: expect.stringMatching(/^session=;.*Expires=Thu, 01 Jan 1970/) as string,
      })
    })
  })
})
