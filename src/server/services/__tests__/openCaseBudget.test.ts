import { describe, expect, it, vi } from 'vitest'

import { ConflictError } from '../../../errors'
import { MockCaseStore } from '../../../testing/mocks/mockCaseStore'
import { CaseStatus } from '../../../../contract/cases/caseStatus'
import { BudgetedPaymentCreator } from '../budgetedPaymentCreator'
import { MAX_OPEN_CASES, OpenCaseBudget } from '../openCaseBudget'

import type { CreatePaymentRequest, PaymentRecord } from '../../../payments/paymentRecord'

interface Load {
  readonly new?: number
  readonly processing?: number
  readonly inFlight?: number
  readonly knownKey?: string
}

function buildBudget(load: Load): OpenCaseBudget {
  const cases = new MockCaseStore()
  cases.countByStatus.mockResolvedValue({
    [CaseStatus.New]: load.new ?? 0,
    [CaseStatus.Processing]: load.processing ?? 0,
    [CaseStatus.NeedsReview]: 9,
    [CaseStatus.AwaitingInfo]: 9,
    [CaseStatus.Escalated]: 9,
    [CaseStatus.Closed]: 9,
  })

  const payments = {
    countInFlight: vi.fn(() => Promise.resolve(load.inFlight ?? 0)),
    hasIdempotencyKey: vi.fn((key: string) => Promise.resolve(key === load.knownKey)),
  }

  return new OpenCaseBudget(cases, payments)
}

describe('OpenCaseBudget', () => {
  describe('assertRoom', () => {
    it('passes one below the limit, counting new, processing and in-flight payments but no other status', async () => {
      const budget = buildBudget({ new: 20, processing: 10, inFlight: MAX_OPEN_CASES - 31 })

      await expect(budget.assertRoom()).resolves.toBeUndefined()
    })

    it('refuses at the limit with a conflict that names it', async () => {
      const refused = buildBudget({ new: 20, processing: 10, inFlight: MAX_OPEN_CASES - 30 }).assertRoom()

      await expect(refused).rejects.toBeInstanceOf(ConflictError)
      await expect(refused).rejects.toThrow(/limit 50/)
    })
  })

  describe('assertRoomForPayment', () => {
    it('lets a replay of an existing payment through even when the budget is used up', async () => {
      const budget = buildBudget({ new: MAX_OPEN_CASES, knownKey: 'pay-1' })

      await expect(budget.assertRoomForPayment('pay-1')).resolves.toBeUndefined()
    })

    it('refuses a new key when the budget is used up', async () => {
      const budget = buildBudget({ new: MAX_OPEN_CASES, knownKey: 'pay-1' })

      await expect(budget.assertRoomForPayment('pay-2')).rejects.toBeInstanceOf(ConflictError)
    })
  })
})

describe('BudgetedPaymentCreator', () => {
  const request = { idempotencyKey: 'pay-2' } as CreatePaymentRequest

  it('creates the payment when there is room', async () => {
    const created = { payment: {} as PaymentRecord, created: true }
    const payments = { createPaymentOutcome: vi.fn(() => Promise.resolve(created)) }

    const result = await new BudgetedPaymentCreator(payments, buildBudget({})).createPaymentOutcome(request)

    expect(result).toBe(created)
  })

  it('creates nothing when the budget is used up', async () => {
    const payments = { createPaymentOutcome: vi.fn() }
    const creator = new BudgetedPaymentCreator(payments, buildBudget({ new: MAX_OPEN_CASES }))

    await expect(creator.createPaymentOutcome(request)).rejects.toBeInstanceOf(ConflictError)
    expect(payments.createPaymentOutcome).not.toHaveBeenCalled()
  })
})
