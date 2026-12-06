import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../create-app'
import { mockAppServices, sessionCookie } from '../../__tests__/mock-app-services'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}
const BASE_HEADERS = {
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
}

function appWith(secureCookie: boolean): ReturnType<typeof createApp> {
  const services = mockAppServices()

  return createApp(mockAppServices({ auth: { ...services.auth, secureCookie } }), nextHandler)
}

describe('securityHeaders', () => {
  describe('when the app is not served over HTTPS', () => {
    it('sets the framing, sniffing and referrer headers on pages and the API, without HSTS', async () => {
      const app = appWith(false)

      const page = await request(app).get('/cases').set('cookie', sessionCookie())
      const api = await request(app).get('/api/health')

      expect(page.headers).toMatchObject(BASE_HEADERS)
      expect(api.headers).toMatchObject(BASE_HEADERS)
      expect(page.headers['strict-transport-security']).toBeUndefined()
    })

    it('does not set a script-src policy', async () => {
      const res = await request(appWith(false)).get('/api/health')

      expect(res.headers['content-security-policy']).not.toContain('script-src')
    })
  })

  describe('when the app is served over HTTPS (production)', () => {
    it('adds Strict-Transport-Security', async () => {
      const res = await request(appWith(true)).get('/api/health')

      expect(res.headers['strict-transport-security']).toBe('max-age=31536000')
    })
  })
})
