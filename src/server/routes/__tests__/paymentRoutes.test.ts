import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'

import { createApp } from '../../createApp'
import { mockAppServices, paymentRecord, sessionCookie } from '../../__tests__/mockAppServices'
import { InsufficientFundsError } from '../../../payments/paymentErrors'
import { toMinorUnits } from '../../../../contract/money/minorUnits'

import type { RequestHandler } from 'express'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}
const BODY = {
  idempotencyKey: 'pay-1',
  rail: 'sepa',
  debitAccountId: 'acme_gmbh_eur',
  amount: '10000',
  currency: 'EUR',
  debtor: { name: 'Acme GmbH', account: 'DE89370400440532013000' },
  creditor: { name: 'Bob Smith', account: 'FR1420041010050500013M02606' },
  remittanceText: 'Invoice 42',
}

describe('POST /api/payments', () => {
  describe('with a valid body', () => {
    it('creates the payment with the amount as bigint and answers it with the amount as a string', async () => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler))
        .post('/api/payments')
        .set('cookie', sessionCookie())
        .send(BODY)

      expect({ status: res.status, amount: res.body.amount, state: res.body.status }).toStrictEqual({
        status: 201,
        amount: '10000',
        state: 'submitted',
      })

      expect(services.payments.createPaymentOutcome).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: 'pay-1',
          amount: toMinorUnits(10_000n),
          remittanceText: 'Invoice 42',
        }),
      )
    })
  })

  describe('when the idempotency key created the payment before', () => {
    it('answers 200 with the same payment', async () => {
      const services = mockAppServices()

      vi.mocked(services.payments.createPaymentOutcome).mockResolvedValue({ payment: paymentRecord(), created: false })

      const res = await request(createApp(services, nextHandler))
        .post('/api/payments')
        .set('cookie', sessionCookie())
        .send(BODY)

      expect(res.status).toBe(200)
    })
  })

  describe('with an invalid body', () => {
    it.each([
      ['a decimal amount', { amount: '100.50' }],
      ['a zero amount', { amount: '0' }],
      ['a negative amount', { amount: '-5' }],
      ['a number instead of a string', { amount: 10000 }],
      ['no idempotency key', { idempotencyKey: '' }],
      ['an unknown rail', { rail: 'swift' }],
      ['an unknown currency', { currency: 'GBP' }],
    ])('answers 400 for %s', async (_name, change) => {
      const services = mockAppServices()

      const res = await request(createApp(services, nextHandler))
        .post('/api/payments')
        .set('cookie', sessionCookie())
        .send({ ...BODY, ...change })

      expect({
        status: res.status,
        called: vi.mocked(services.payments.createPaymentOutcome).mock.calls.length,
      }).toStrictEqual({
        status: 400,
        called: 0,
      })
    })
  })

  describe('when the account cannot cover the payment', () => {
    it('answers 400 with the domain error', async () => {
      const services = mockAppServices()

      vi.mocked(services.payments.createPaymentOutcome).mockRejectedValue(new InsufficientFundsError('Balance 0'))

      const res = await request(createApp(services, nextHandler))
        .post('/api/payments')
        .set('cookie', sessionCookie())
        .send(BODY)

      expect({ status: res.status, code: res.body.error.code }).toStrictEqual({ status: 400, code: 'validation_error' })
    })
  })
})
