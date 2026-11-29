import type { Transaction } from 'kysely'

import type { DB } from '../db/schema'
import type { LedgerTransaction, PostTransactionRequest, ReverseTransactionRequest } from './ledgerTypes'

/** Posts balanced transactions. The only way money moves. */
export interface LedgerWriter {
  /**
   * Binds the writer to an open database transaction, so the entries commit or roll back together with the
   * caller's other writes (case status, approval, audit entry). The mock returns itself.
   * @param trx - the open transaction
   * @returns a writer whose `post` and `reverse` run inside `trx`
   */
  withTransaction(trx: Transaction<DB>): LedgerWriter

  /**
   * Posts one transaction atomically. Repeating an `idempotencyKey` returns the original transaction.
   * @param request - entries (summing to zero, in one currency), reason and idempotency key
   * @returns the posted transaction
   */
  post(request: PostTransactionRequest): Promise<LedgerTransaction>

  /**
   * Posts the opposite entries of an earlier transaction, linked to it with `reversesId`.
   * @param request - the transaction to reverse and an idempotency key
   * @returns the reversing transaction
   */
  reverse(request: ReverseTransactionRequest): Promise<LedgerTransaction>
}
