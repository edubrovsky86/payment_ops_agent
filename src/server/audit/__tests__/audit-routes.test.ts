import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../create-app'
import { mockAppServices, sessionCookie } from '../../__tests__/mock-app-services'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('GET /api/audit', () => {
  it('passes the filters and the session to the service', async () => {
    const services = mockAppServices()

    const res = await request(createApp(services, nextHandler))
      .get('/api/audit?decision=blocked&action=return_to_sender&page=2')
      .set('cookie', sessionCookie())

    expect({ status: res.status, body: res.body }).toStrictEqual({
      status: 200,
      body: { rows: [], total: 0, page: 1, pageSize: 50 },
    })

    expect(services.audit.list).toHaveBeenCalledWith(
      { decision: 'blocked', action: 'return_to_sender', page: 2 },
      { role: 'ops', displayName: 'Ada' },
    )
  })

  it('answers 400 for an unknown decision', async () => {
    const res = await request(createApp(mockAppServices(), nextHandler))
      .get('/api/audit?decision=maybe')
      .set('cookie', sessionCookie())

    expect(res.status).toBe(400)
  })
})
