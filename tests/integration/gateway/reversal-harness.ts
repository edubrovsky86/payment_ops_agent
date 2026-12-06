import { randomUUID } from 'node:crypto'

import { ReversalDeskService } from '../../../src/gateway/reversals/reversal-desk.service'
import { ReversalRequestRepository } from '../../../src/gateway/reversals/reversal-request.repository'
import { accountIdSchema, reversalRequestIdSchema } from '../../../contract/ids/entity-ids.types'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { Currency } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'
import { createHarness } from './gateway-harness'

import type { Harness } from './gateway-harness'
import type { UserActor } from '../../../src/gateway/policy/policy-actor'
import type { ReversalRequestOutcome } from '../../../src/gateway/reversals/reversal-outcome.types'
import type { ReversalRequestId, TransactionId } from '../../../contract/ids/entity-ids.types'

export const CUSTOMER = 'acme_gmbh_eur'
export const FUNDING = 'funding_sepa'
/** 1,000.00 EUR. */
export const FUNDED = 100_000n

export interface ReversalHarness extends Harness {
  readonly desk: ReversalDeskService
  readonly requests: ReversalRequestRepository
}

export async function createReversalHarness(): Promise<ReversalHarness> {
  const harness = await createHarness()

  return {
    ...harness,
    desk: new ReversalDeskService({ db: harness.db, ledger: harness.ledger }),
    requests: new ReversalRequestRepository(harness.db),
  }
}

/** Moves `amount` cents from one EUR account to another with reason `funding`, as the seed's opening balances do. */
export async function transfer(
  harness: Harness,
  move: { readonly from: string; readonly to: string; readonly amount: bigint },
): Promise<TransactionId> {
  const posted = await harness.ledger.post({
    idempotencyKey: `test:${randomUUID()}`,
    reason: LedgerReason.Funding,
    entries: [
      { accountId: accountIdSchema.parse(move.from), amount: toMinorUnits(0n - move.amount), currency: Currency.Eur },
      { accountId: accountIdSchema.parse(move.to), amount: toMinorUnits(move.amount), currency: Currency.Eur },
    ],
  })

  return posted.id
}

/** The demo customer's opening balance: the posting an operator reverses when it went to the wrong account. */
export function fundCustomer(harness: Harness, amount: bigint = FUNDED): Promise<TransactionId> {
  return transfer(harness, { from: FUNDING, to: CUSTOMER, amount })
}

/** Asks for a reversal with a fresh idempotency key. */
export function requestReversal(
  harness: ReversalHarness,
  transactionId: TransactionId,
  requester: UserActor,
): Promise<ReversalRequestOutcome> {
  return harness.desk.request({
    transactionId,
    requester,
    reason: 'Posted to the wrong account',
    idempotencyKey: randomUUID(),
  })
}

/** Asks for a reversal that must open, and returns the request id. */
export async function openRequest(
  harness: ReversalHarness,
  transactionId: TransactionId,
  requester: UserActor,
): Promise<ReversalRequestId> {
  const outcome = await requestReversal(harness, transactionId, requester)

  if (outcome.type !== 'reversalRequested') throw new Error(`Expected an open request, got ${JSON.stringify(outcome)}`)

  return outcome.requestId
}

/** Stores an open request straight in the database, past the desk's checks. */
export async function insertOpenRequest(
  harness: Harness,
  transactionId: TransactionId,
  requestedBy: string,
): Promise<ReversalRequestId> {
  const id = randomUUID()

  await harness.db
    .insertInto('reversal_requests')
    .values({
      id,
      idempotency_key: id,
      transaction_id: transactionId,
      requested_by: requestedBy,
      reason: 'Inserted by the test',
      status: 'open',
    })
    .execute()

  return reversalRequestIdSchema.parse(id)
}

/** The audit entries that reference these transactions, oldest first. */
export async function auditOf(harness: Harness, ...references: readonly string[]) {
  return harness.db
    .selectFrom('audit_log')
    .select(['case_id', 'actor', 'event', 'decision', 'reason', 'reference'])
    .where('reference', 'in', references)
    .orderBy('seq')
    .execute()
}

/** The reversals posted for a transaction. */
export async function reversalsOf(harness: Harness, transactionId: TransactionId) {
  return harness.db
    .selectFrom('ledger_transactions')
    .select(['id', 'idempotency_key', 'reason'])
    .where('reverses_id', '=', transactionId)
    .execute()
}
