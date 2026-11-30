import express from 'express'
import { z } from 'zod'

import { idempotencyKeySchema } from '../../types/apiFields'
import { accountIdSchema } from '../../types/entityIds'
import { currencySchema, positiveMinorUnitsSchema } from '../../types/money'
import { partySchema, paymentSchema } from '../../types/payment'
import { RailName } from '../../types/railName'
import { parseInput } from './requestParsing'

import type { Router } from 'express'
import type { PaymentService } from '../../payments/paymentService'

const HTTP_CREATED = 201

/** Body of `POST /api/payments`. The amount is a decimal string of minor units. */
export const createPaymentRequestSchema = z.object({
  idempotencyKey: idempotencyKeySchema,
  rail: z.enum(RailName),
  debitAccountId: accountIdSchema,
  amount: positiveMinorUnitsSchema,
  currency: currencySchema,
  debtor: partySchema,
  creditor: partySchema,
  remittanceText: z.string().default(''),
})

/** What the payment route calls. */
export type PaymentCreator = Pick<PaymentService, 'createPayment'>

/**
 * `POST /api/payments`: creates a payment, idempotent on `idempotencyKey`. The answer is the payment as it
 * stands: `submitted`, `rejected` when the rail refused it, or `created` when the rail did not answer yet.
 */
export function createPaymentRoutes(payments: PaymentCreator): Router {
  const router = express.Router()
  router.post('/', async (req, res) => {
    const body = parseInput(createPaymentRequestSchema, req.body)
    const payment = await payments.createPayment(body)
    res.status(HTTP_CREATED).json(z.encode(paymentSchema, payment))
  })
  return router
}
