import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { ConflictError } from '../../../../contract/errors/app.errors'
import { mockService } from '../../__tests__/mock-app-services'
import { REASON_CODES_BY_RAIL } from '../../../../contract/rails/reason-codes'
import { loadScenarioFile } from '../../../rails/sepa-sim/sepa-scenario/load-scenario-file'
import { outcomeFor } from '../../../rails/sepa-sim/sepa-scenario/sepa-scenario'
import { loadStablecoinScenario, planOutcome } from '../../../rails/stablecoin-sim/stablecoin-scenario'
import { nameSimilarity, SANCTIONS_MATCH_THRESHOLD } from '../../../screening/screen-payment/match-name'
import { screenPayment } from '../../../screening/screen-payment/screen-payment'
import { paymentIdSchema } from '../../../../contract/ids/entity-ids.types'
import { RailName } from '../../../../contract/rails/rail-types'
import { DEMO_PAYMENTS } from '../demo-batch-payments'
import { DemoBatchService } from '../demo-batch.service'

import type { CreatePaymentRequest, PaymentRecord } from '../../../payments/payment-record.types'
import type { PaymentService } from '../../../payments/creation/payment.service'
import type { RailInstruction } from '../../../rails/rail.types'

const SCENARIOS_DIR = path.join(import.meta.dirname, '../../../../scenarios')
const PAYMENT_ID = paymentIdSchema.parse('payment-1')

function instructionOf(demo: (typeof DEMO_PAYMENTS)[number]): RailInstruction {
  const { amount, currency, debtor, creditor, remittanceText } = demo.request

  return { paymentId: PAYMENT_ID, amount, currency, debtor, creditor, remittanceText }
}

function buildService(room: 'room' | 'full', alreadyCreated = new Set<string>()) {
  const keys: string[] = []

  const payments = mockService<PaymentService>({
    assertRoomFor: vi.fn(() =>
      room === 'room' ? Promise.resolve() : Promise.reject(new ConflictError('42 cases are waiting (limit 50)')),
    ),
    createPaymentOutcome: vi.fn((request: CreatePaymentRequest) => {
      keys.push(request.idempotencyKey)
      return Promise.resolve({ payment: {} as PaymentRecord, created: !alreadyCreated.has(request.idempotencyKey) })
    }),
  })

  return { service: new DemoBatchService(payments), payments, keys }
}

describe('DemoBatchService', () => {
  describe('loadBatch', () => {
    describe('when the open-case budget has room for the whole batch', () => {
      it('asks for room for every demo payment and creates them under keys derived from the batch id', async () => {
        const { service, payments, keys } = buildService('room')

        const result = await service.loadBatch({ batchId: 'b1' })

        expect(result).toStrictEqual({ batchId: 'b1', paymentsCreated: DEMO_PAYMENTS.length })
        expect(payments.assertRoomFor).toHaveBeenCalledWith(keys)
        expect(keys).toStrictEqual(DEMO_PAYMENTS.map((demo) => `demo:b1:${demo.id}`))
      })

      it('makes a batch id when none is given', async () => {
        const { service } = buildService('room')

        const result = await service.loadBatch({})

        expect(result.batchId).toMatch(/^[0-9a-f-]{36}$/)
      })

      it('counts only the payments this call created on a replay', async () => {
        const replayed = new Set(DEMO_PAYMENTS.map((demo) => `demo:b1:${demo.id}`))
        const { service } = buildService('room', replayed)

        expect(await service.loadBatch({ batchId: 'b1' })).toStrictEqual({ batchId: 'b1', paymentsCreated: 0 })
      })
    })

    describe('when the open-case budget has no room for the whole batch', () => {
      it('refuses with a conflict and creates nothing', async () => {
        const { service, payments } = buildService('full')

        await expect(service.loadBatch({ batchId: 'b2' })).rejects.toBeInstanceOf(ConflictError)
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

  it('includes payments to listed parties, which screening refuses at creation', () => {
    const matches = DEMO_PAYMENTS.filter(
      (demo) =>
        screenPayment({ debtor: demo.request.debtor, creditor: demo.request.creditor }).type !== 'screeningClear',
    )

    expect(matches.map((demo) => demo.id)).toStrictEqual([
      'screened-name-variant',
      'screened-entity-suffix',
      'screened-alias',
      'screened-wallet',
    ])
  })

  it('has a sanctions variant that is a fuzzy match, not an exact alias', () => {
    const variant = nameSimilarity('Mohamad Alrashidi', 'Muhammad Al-Rashidi')

    expect(variant).toBeGreaterThanOrEqual(SANCTIONS_MATCH_THRESHOLD)
    expect(variant).toBeLessThan(1)
  })
})
