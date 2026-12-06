import { ConflictError } from '../../../contract/errors/app.errors'
import { assertValidEntries, isSameRequest } from './ledgerEntries'
import { findByKey, findAccounts, findByKeyOrThrow } from './ledgerReads'

import type { Transaction } from 'kysely'
import type { DB } from '../../db'
import type { TransactionId } from '../../../contract/ids/entityIds.types'
import type { LedgerTransaction, PostTransactionRequest } from '../shared/ledger.types'

export function replay(
  existing: LedgerTransaction,
  request: PostTransactionRequest,
  reversesId: TransactionId | null,
): LedgerTransaction {
  if (existing.reversesId !== reversesId || !isSameRequest(existing, request)) {
    throw new ConflictError(`Idempotency key reused with a different request: ${request.idempotencyKey}`)
  }
  return existing
}

export async function postIn(
  trx: Transaction<DB>,
  request: PostTransactionRequest,
  reversesId: TransactionId | null,
): Promise<LedgerTransaction> {
  const existing = await findByKey(trx, request.idempotencyKey)
  if (existing) return replay(existing, request, reversesId)

  const accounts = await findAccounts(
    trx,
    request.entries.map((entry) => entry.accountId),
  )

  assertValidEntries(request.entries, accounts)

  const inserted = await trx
    .insertInto('ledger_transactions')
    .values({
      idempotency_key: request.idempotencyKey,
      reason: request.reason,
      reverses_id: reversesId,
      payment_id: request.reference?.paymentId ?? null,
      case_id: request.reference?.caseId ?? null,
    })
    .onConflict((oc) => oc.column('idempotency_key').doNothing())
    .returning('id')
    .executeTakeFirst()

  if (!inserted) return replay(await findByKeyOrThrow(trx, request.idempotencyKey), request, reversesId)

  await trx
    .insertInto('ledger_entries')
    .values(
      request.entries.map((entry) => ({
        transaction_id: inserted.id,
        account_id: entry.accountId,
        amount: entry.amount,
        currency: entry.currency,
      })),
    )
    .execute()

  return findByKeyOrThrow(trx, request.idempotencyKey)
}
