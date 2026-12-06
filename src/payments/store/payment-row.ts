import { z } from 'zod'
import { PaymentStatus } from '../../../contract/payments/payment.types'
import { RailName } from '../../../contract/rails/rail-types'
import { partiesOf } from './payment-party-columns'
import { accountIdSchema, paymentIdSchema } from '../../../contract/ids/entity-ids.types'
import { currencySchema } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { Selectable } from 'kysely'
import type { Payments } from '../../db'
import type { PaymentRecord } from '../payment-record.types'

const paymentStatusSchema = z.enum(PaymentStatus)
const railNameSchema = z.enum(RailName)

/** Parses a `payments` row into the stored payment. */
export function toRecord(row: Selectable<Payments>): PaymentRecord {
  return {
    id: paymentIdSchema.parse(row.id),
    idempotencyKey: row.idempotency_key,
    rail: railNameSchema.parse(row.rail),
    status: paymentStatusSchema.parse(row.status),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
    debitAccountId: accountIdSchema.parse(row.debit_account_id),
    ...partiesOf(row),
    remittanceText: row.remittance_text,
    ...(row.resends_payment_id === null ? {} : { resendsPaymentId: paymentIdSchema.parse(row.resends_payment_id) }),
    createdAt: row.created_at.toISOString(),
    ...(row.settled_at === null ? {} : { settledAt: row.settled_at.toISOString() }),
    ...(row.case_opened_at === null ? {} : { caseOpenedAt: row.case_opened_at.toISOString() }),
  }
}
