import { ConflictError, NotFoundError } from '../../../contract/errors/app.errors'
import { LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { negateEntries } from '../ledger-entries'
import { findByKey, loadTransaction } from './ledger-reads'
import { postIn } from './ledger-posting'

import type { Transaction } from 'kysely'
import type { DB } from '../../db'
import type { LedgerTransaction, PostTransactionRequest, ReverseTransactionRequest } from '../ledger.types'

async function assertReversible(trx: Transaction<DB>, original: LedgerTransaction): Promise<void> {
  if (original.reversesId !== null) throw new ConflictError('A reversal cannot be reversed')

  const reversal = await trx
    .selectFrom('ledger_transactions')
    .select('id')
    .where('reverses_id', '=', original.id)
    .executeTakeFirst()

  if (reversal) throw new ConflictError('Transaction is already reversed')
}

export async function reverseIn(trx: Transaction<DB>, request: ReverseTransactionRequest): Promise<LedgerTransaction> {
  const lockedRow = await trx
    .selectFrom('ledger_transactions')
    .select('id')
    .where('id', '=', request.transactionId)
    .forUpdate()
    .executeTakeFirst()

  if (!lockedRow) throw new NotFoundError(`Transaction not found: ${request.transactionId}`)

  const original = await loadTransaction(trx, request.transactionId)

  const reversal: PostTransactionRequest = {
    entries: negateEntries(original.entries),
    idempotencyKey: request.idempotencyKey,
    reason: LedgerReason.Reversal,
    reference: original.reference,
  }

  if (!(await findByKey(trx, request.idempotencyKey))) await assertReversible(trx, original)

  return postIn(trx, reversal, original.id)
}
