import { z } from 'zod'

import { isoDateSchema } from './apiFields'
import { AccountKind } from '../ledger/accountKind'
import { accountIdSchema, caseIdSchema, transactionIdSchema } from '../types/entityIds'
import { LedgerReason } from '../ledger/ledgerReason'
import { currencySchema } from '../money/currency'
import { minorUnitsSchema } from '../money/minorUnits'

/** One entry of a ledger transaction or of a dry run, with the account named instead of identified. */
export const previewEntrySchema = z.object({
  accountName: z.string().min(1),
  amount: minorUnitsSchema,
  currency: currencySchema,
})

/** One account in the ledger explorer. */
export const accountViewSchema = z.object({
  id: accountIdSchema,
  name: z.string().min(1),
  kind: z.enum(AccountKind),
  currency: currencySchema,
  balance: minorUnitsSchema,
})
export type AccountView = z.infer<typeof accountViewSchema>

/** Response of `GET /api/ledger/accounts`. */
export const accountsResponseSchema = z.object({ accounts: z.array(accountViewSchema) })
export type AccountsResponse = z.infer<typeof accountsResponseSchema>

/** One ledger transaction with its entries. */
export const transactionViewSchema = z.object({
  id: transactionIdSchema,
  reason: z.enum(LedgerReason),
  reversesId: transactionIdSchema.nullable(),
  caseId: caseIdSchema.nullable(),
  createdAt: isoDateSchema,
  entries: z.array(previewEntrySchema),
})
export type TransactionView = z.infer<typeof transactionViewSchema>

/** Response of `GET /api/ledger/transactions`. */
export const transactionsResponseSchema = z.object({ transactions: z.array(transactionViewSchema) })
export type TransactionsResponse = z.infer<typeof transactionsResponseSchema>
