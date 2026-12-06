import { z } from 'zod'
import {
  accountIdSchema,
  caseIdSchema,
  paymentIdSchema,
  transactionIdSchema,
} from '../../../contract/ids/entity-ids.types'
import { AccountKind, LedgerReason } from '../../../contract/ledger/ledger-enums.consts'
import { currencySchema } from '../../../contract/money/currency'
import { toMinorUnits } from '../../../contract/money/minor-units'

import type { Selectable } from 'kysely'
import type { LedgerEntries, LedgerTransactions, Accounts } from '../../db'
import type { LedgerAccount, LedgerEntry, LedgerReference, LedgerTransaction } from '../ledger.types'

export const accountKindSchema = z.enum(AccountKind)

export const ledgerReasonSchema = z.enum(LedgerReason)

function toReference(row: Selectable<LedgerTransactions>): LedgerReference {
  return {
    ...(row.payment_id === null ? {} : { paymentId: paymentIdSchema.parse(row.payment_id) }),
    ...(row.case_id === null ? {} : { caseId: caseIdSchema.parse(row.case_id) }),
  }
}

function toEntry(row: Selectable<LedgerEntries>): LedgerEntry {
  return {
    accountId: accountIdSchema.parse(row.account_id),
    amount: toMinorUnits(BigInt(row.amount)),
    currency: currencySchema.parse(row.currency),
  }
}

export function toTransaction(
  row: Selectable<LedgerTransactions>,
  entries: readonly Selectable<LedgerEntries>[],
): LedgerTransaction {
  return {
    id: transactionIdSchema.parse(row.id),
    idempotencyKey: row.idempotency_key,
    reason: ledgerReasonSchema.parse(row.reason),
    reversesId: row.reverses_id === null ? null : transactionIdSchema.parse(row.reverses_id),
    reference: toReference(row),
    createdAt: row.created_at,
    entries: entries.map(toEntry),
  }
}

export function toAccount(row: Selectable<Accounts>): LedgerAccount {
  return {
    id: accountIdSchema.parse(row.id),
    name: row.name,
    kind: accountKindSchema.parse(row.kind),
    currency: currencySchema.parse(row.currency),
  }
}
