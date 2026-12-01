import request from 'supertest'
import { describe, expect, it } from 'vitest'

import { createApp } from '../../createApp'
import { CASE_ID, mockAppServices, sessionCookie } from '../../__tests__/mockAppServices'
import { accountIdSchema, transactionIdSchema } from '../../../../contract/ids/entityIds'
import { toMinorUnits } from '../../../../contract/money/minorUnits'

import type { RequestHandler } from 'express'
import { vi } from 'vitest'

const nextHandler: RequestHandler = (_req, res) => {
  res.send('next page')
}

describe('/api/ledger', () => {
  describe('GET /accounts', () => {
    it('returns the accounts with balances as strings', async () => {
      const services = mockAppServices()

      vi.mocked(services.ledger.accounts).mockResolvedValue({
        accounts: [
          {
            id: accountIdSchema.parse('suspense_sepa'),
            name: 'suspense_sepa',
            kind: 'system',
            currency: 'EUR',
            balance: toMinorUnits(-5n),
          },
        ],
      })

      const res = await request(createApp(services, nextHandler))
        .get('/api/ledger/accounts')
        .set('cookie', sessionCookie())

      expect({ status: res.status, balance: res.body.accounts[0].balance }).toStrictEqual({
        status: 200,
        balance: '-5',
      })
    })
  })

  describe('GET /transactions', () => {
    it('returns the transactions, optionally of one case', async () => {
      const services = mockAppServices()

      vi.mocked(services.ledger.transactions).mockResolvedValue({
        transactions: [
          {
            id: transactionIdSchema.parse('tx-1'),
            reason: 'fix_return_to_sender',
            reversesId: null,
            caseId: CASE_ID,
            createdAt: '2026-01-01T10:00:00.000Z',
            entries: [{ accountName: 'suspense_sepa', amount: toMinorUnits(-100n), currency: 'EUR' }],
          },
        ],
      })

      const res = await request(createApp(services, nextHandler))
        .get(`/api/ledger/transactions?caseId=${CASE_ID}`)
        .set('cookie', sessionCookie())

      expect({ status: res.status, amount: res.body.transactions[0].entries[0].amount }).toStrictEqual({
        status: 200,
        amount: '-100',
      })

      expect(services.ledger.transactions).toHaveBeenCalledWith(
        { caseId: CASE_ID },
        { role: 'ops', displayName: 'Ada' },
      )
    })

    it('answers 400 for an empty case id', async () => {
      const res = await request(createApp(mockAppServices(), nextHandler))
        .get('/api/ledger/transactions?caseId=')
        .set('cookie', sessionCookie())

      expect(res.status).toBe(400)
    })
  })

  describe('GET /suspense-aging', () => {
    it('returns each rail bucket with its amount as a string', async () => {
      const services = mockAppServices()

      vi.mocked(services.reconciliation.suspenseAging).mockResolvedValue({
        asOf: '2026-01-01T10:00:00.000Z',
        rails: [
          {
            rail: 'sepa',
            currency: 'EUR',
            buckets: [{ bucket: 'over_7d', count: 2, amount: toMinorUnits(12_345n) }],
          },
        ],
      })

      const res = await request(createApp(services, nextHandler))
        .get('/api/ledger/suspense-aging')
        .set('cookie', sessionCookie())

      expect({ status: res.status, bucket: res.body.rails[0].buckets[0] }).toStrictEqual({
        status: 200,
        bucket: { bucket: 'over_7d', count: 2, amount: '12345' },
      })
    })
  })

  describe('GET /reconciliation', () => {
    it('returns each check with balance, payments and difference as strings', async () => {
      const services = mockAppServices()

      vi.mocked(services.reconciliation.reconciliation).mockResolvedValue({
        asOf: '2026-01-01T10:00:00.000Z',
        rails: [
          {
            rail: 'stablecoin',
            currency: 'USDC',
            lines: [
              {
                check: 'holds',
                accountName: 'holds_stable',
                ledgerBalance: toMinorUnits(5n),
                paymentTotal: toMinorUnits(7n),
                paymentCount: 1,
                difference: toMinorUnits(-2n),
              },
            ],
          },
        ],
      })

      const res = await request(createApp(services, nextHandler))
        .get('/api/ledger/reconciliation')
        .set('cookie', sessionCookie())

      expect({ status: res.status, line: res.body.rails[0].lines[0] }).toStrictEqual({
        status: 200,
        line: {
          check: 'holds',
          accountName: 'holds_stable',
          ledgerBalance: '5',
          paymentTotal: '7',
          paymentCount: 1,
          difference: '-2',
        },
      })
    })

    it('answers 401 without a session', async () => {
      const res = await request(createApp(mockAppServices(), nextHandler)).get('/api/ledger/reconciliation')

      expect(res.status).toBe(401)
    })
  })
})
