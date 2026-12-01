import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { ConflictError } from '../../../errors'
import { MockCaseStore } from '../../../testing/mocks/mockCaseStore'
import { REASON_CODES_BY_RAIL } from '../../../../contract/rails/reasonCodes'
import { loadScenarioFile } from '../../../rails/sepa-sim/sepaScenarioFile'
import { outcomeFor } from '../../../rails/sepa-sim/sepaScenario'
import { loadStablecoinScenario } from '../../../rails/stablecoin-sim'
import { planOutcome } from '../../../rails/stablecoin-sim/stablecoinOutcome'
import { nameSimilarity, SANCTIONS_MATCH_THRESHOLD, screenPayment } from '../../../screening'
import { CaseStatus } from '../../../../contract/cases/caseEnums'
import { paymentIdSchema } from '../../../../contract/ids/entityIds'
import { RailName } from '../../../../contract/rails/railTypes'
import { DEMO_PAYMENTS } from '../demoBatchPayments'
import { DemoBatchService } from '../demoBatchService'
import { MAX_OPEN_CASES, OpenCaseBudget } from '../openCaseBudget'

import type { CreatePaymentRequest, PaymentRecord } from '../../../payments/paymentRecord'
import type { RailInstruction } from '../../../rails/rail'

const SCENARIOS_DIR = path.join(import.meta.dirname, '../../../../scenarios')
const PAYMENT_ID = paymentIdSchema.parse('payment-1')

function instructionOf(demo: (typeof DEMO_PAYMENTS)[number]): RailInstruction {
  const { amount, currency, debtor, creditor, remittanceText } = demo.request

  return { paymentId: PAYMENT_ID, amount, currency, debtor, creditor, remittanceText }
}

function counts(open: { new?: number; processing?: number }): Record<CaseStatus, number> {
  return {
    [CaseStatus.New]: open.new ?? 0,
    [CaseStatus.Processing]: open.processing ?? 0,
    [CaseStatus.NeedsReview]: 7,
    [CaseStatus.AwaitingInfo]: 0,
    [CaseStatus.Escalated]: 0,
    [CaseStatus.Closed]: 0,
  }
}

function buildService(
  open: { new?: number; processing?: number; inFlight?: number },
  alreadyCreated = new Set<string>(),
) {
  const keys: string[] = []

  const payments = {
    createPaymentOutcome: vi.fn((request: CreatePaymentRequest) => {
      keys.push(request.idempotencyKey)
      return Promise.resolve({ payment: {} as PaymentRecord, created: !alreadyCreated.has(request.idempotencyKey) })
    }),
  }

  const cases = new MockCaseStore()
  cases.countByStatus.mockResolvedValue(counts(open))

  const inFlight = {
    countInFlight: vi.fn(() => Promise.resolve(open.inFlight ?? 0)),
    hasIdempotencyKey: vi.fn(() => Promise.resolve(false)),
  }

  return { service: new DemoBatchService(payments, new OpenCaseBudget(cases, inFlight)), payments, keys }
}

describe('DemoBatchService', () => {
  describe('loadBatch', () => {
    describe('when fewer than MAX_OPEN_CASES cases are new or processing', () => {
      it('creates every demo payment under keys derived from the batch id', async () => {
        const { service, keys } = buildService({ new: 20, processing: MAX_OPEN_CASES - 21 })

        const result = await service.loadBatch({ batchId: 'b1' })

        expect(result).toStrictEqual({ batchId: 'b1', paymentsCreated: DEMO_PAYMENTS.length })
        expect(keys).toStrictEqual(DEMO_PAYMENTS.map((demo) => `demo:b1:${demo.id}`))
      })

      it('makes a batch id when none is given', async () => {
        const { service } = buildService({})

        const result = await service.loadBatch({})

        expect(result.batchId).toMatch(/^[0-9a-f-]{36}$/)
      })

      it('counts only the payments this call created on a replay', async () => {
        const replayed = new Set(DEMO_PAYMENTS.map((demo) => `demo:b1:${demo.id}`))
        const { service } = buildService({}, replayed)

        expect(await service.loadBatch({ batchId: 'b1' })).toStrictEqual({ batchId: 'b1', paymentsCreated: 0 })
      })
    })

    describe('when MAX_OPEN_CASES cases are new or processing', () => {
      it('refuses with a conflict and creates nothing', async () => {
        const { service, payments } = buildService({ new: 30, processing: MAX_OPEN_CASES - 30 })

        const refused = service.loadBatch({ batchId: 'b2' })

        await expect(refused).rejects.toBeInstanceOf(ConflictError)
        await expect(refused).rejects.toThrow(/limit 50/)
        expect(payments.createPaymentOutcome).not.toHaveBeenCalled()
      })

      it('also counts the demo payments still in flight', async () => {
        const { service, payments } = buildService({ new: 10, inFlight: MAX_OPEN_CASES - 10 })

        await expect(service.loadBatch({ batchId: 'b3' })).rejects.toBeInstanceOf(ConflictError)
        expect(payments.createPaymentOutcome).not.toHaveBeenCalled()
      })
    })
  })
})

describe('DEMO_PAYMENTS', () => {
  const sepa = DEMO_PAYMENTS.filter((demo) => demo.request.rail === RailName.Sepa)

  it('has unique ids and about thirty payments', () => {
    expect(new Set(DEMO_PAYMENTS.map((demo) => demo.id)).size).toBe(DEMO_PAYMENTS.length)
    expect(DEMO_PAYMENTS.length).toBeGreaterThanOrEqual(25)
    expect(DEMO_PAYMENTS.length).toBeLessThanOrEqual(35)
  })

  it('makes the SEPA simulator fail the payment with every SEPA reason code', async () => {
    const scenario = await loadScenarioFile(path.join(SCENARIOS_DIR, 'sepa', 'demo.json'))
    const codes = new Set<string>()

    for (const demo of sepa) {
      const outcome = outcomeFor(scenario, instructionOf(demo))

      if ('reasonCode' in outcome) codes.add(outcome.reasonCode)
    }

    expect([...codes].sort()).toStrictEqual([...REASON_CODES_BY_RAIL[RailName.Sepa]].sort())
  })

  it('makes the stablecoin simulator fail payments for the codes a scenario can produce by address', async () => {
    const scenario = await loadStablecoinScenario(path.join(SCENARIOS_DIR, 'stablecoin', 'default.json'))
    const codes = new Set<string>()

    for (const demo of DEMO_PAYMENTS.filter((payment) => payment.request.rail === RailName.Stablecoin)) {
      const outcome = planOutcome(instructionOf(demo), scenario)

      if (outcome.type === 'rejected') codes.add(outcome.reasonCode)
    }

    expect([...codes].sort()).toStrictEqual(['SC_ADDRESS_FLAGGED', 'SC_WRONG_NETWORK'])
  })

  it('includes sanctions near-matches the screening catches', () => {
    const matches = DEMO_PAYMENTS.filter(
      (demo) =>
        screenPayment({ debtor: demo.request.debtor, creditor: demo.request.creditor }).type !== 'screeningClear',
    )

    expect(matches.map((demo) => demo.id)).toStrictEqual(
      expect.arrayContaining([
        'sanctions-individual-variant',
        'sanctions-entity-suffix',
        'sanctions-alias-on-bad-iban',
        'sanctioned-wallet',
      ]),
    )
  })

  it('has a sanctions variant that is a fuzzy match, not an exact alias', () => {
    const variant = nameSimilarity('Mohamad Alrashidi', 'Muhammad Al-Rashidi')

    expect(variant).toBeGreaterThanOrEqual(SANCTIONS_MATCH_THRESHOLD)
    expect(variant).toBeLessThan(1)
  })
})
