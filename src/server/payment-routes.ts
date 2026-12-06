import express from 'express'
import { z } from 'zod'

import { idempotencyKeySchema } from '../../contract/api/api-fields.types'
import { accountIdSchema } from '../../contract/ids/entity-ids.types'
import { currencySchema } from '../../contract/money/currency'
import { positiveMinorUnitsSchema } from '../../contract/money/minor-units'
import { partySchema, RailName } from '../../contract/rails/rail-types'
import { paymentSchema } from '../../contract/payments/payment.types'
import { parseInput } from './request-parsing'
import { requireReviewer } from './role-access'
import { HttpStatus } from '../../contract/api/http-status.consts'

import type { Router } from 'express'
import type { PaymentService } from '../payments'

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

/**
 * `POST /api/payments`: creates a payment (201), idempotent on `idempotencyKey` (200 when the key created it before). The answer is the payment as it
 * stands: `submitted`, `rejected` when the rail refused it, or `created` when the rail did not answer yet.
 */
export function createPaymentRoutes(payments: PaymentService): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.post('/', async (req, res) => {
    const body = parseInput(createPaymentRequestSchema, req.body)
    const { payment, created } = await payments.createPaymentOutcome(body)

    res.status(created ? HttpStatus.Created : HttpStatus.Ok).json(z.encode(paymentSchema, payment))
  })

  return router
}
