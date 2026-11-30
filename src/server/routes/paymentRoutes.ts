import express from 'express'
import { z } from 'zod'

import { idempotencyKeySchema } from '../../api-contract/apiFields'
import { accountIdSchema } from '../../types/entityIds'
import { currencySchema } from '../../money/currency'
import { positiveMinorUnitsSchema } from '../../money/minorUnits'
import { partySchema } from '../../rails/party'
import { paymentSchema } from '../../payments/payment'
import { RailName } from '../../rails/railName'
import { parseInput } from './requestParsing'

import { requireReviewer } from './routeRoles'

import type { Router } from 'express'
import type { PaymentService } from '../../payments/paymentService'

const HTTP_CREATED = 201
const HTTP_OK = 200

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
export type PaymentCreator = Pick<PaymentService, 'createPaymentOutcome'>

/**
 * `POST /api/payments`: creates a payment (201), idempotent on `idempotencyKey` (200 when the key created it before). The answer is the payment as it
 * stands: `submitted`, `rejected` when the rail refused it, or `created` when the rail did not answer yet.
 */
export function createPaymentRoutes(payments: PaymentCreator): Router {
  const router = express.Router()

  router.use(requireReviewer())

  router.post('/', async (req, res) => {
    const body = parseInput(createPaymentRequestSchema, req.body)
    const { payment, created } = await payments.createPaymentOutcome(body)

    res.status(created ? HTTP_CREATED : HTTP_OK).json(z.encode(paymentSchema, payment))
  })

  return router
}
