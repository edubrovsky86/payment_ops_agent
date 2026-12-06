import { z } from 'zod'

import { isoDateSchema } from './api-fields.types'
import { AccountKind, LedgerReason } from '../ledger/ledger-enums.consts'
import { accountIdSchema, caseIdSchema, transactionIdSchema } from '../ids/entity-ids.types'
import { currencySchema } from '../money/currency'
import { minorUnitsSchema } from '../money/minor-units'
import { RailName } from '../rails/rail-types'

/** How long money has sat in a rail's suspense account. The bounds live with the bucketing in `src/ledger`. */
export const SuspenseAgeBucket = {
  UnderOneHour: 'under_1h',
  OneHourToOneDay: '1h_to_24h',
  OneDayToSevenDays: '1d_to_7d',
  OverSevenDays: 'over_7d',
} as const

export type SuspenseAgeBucket = (typeof SuspenseAgeBucket)[keyof typeof SuspenseAgeBucket]

/** A rail system account checked against the payments whose money it should hold. */
export const ReconciliationCheck = {
  Holds: 'holds',
  RailSettlement: 'rail_settlement',
  Suspense: 'suspense',
} as const

export type ReconciliationCheck = (typeof ReconciliationCheck)[keyof typeof ReconciliationCheck]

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
  /** Each entry also carries its account's id, so the page can name system accounts in words. */
  entries: z.array(previewEntrySchema.extend({ accountId: accountIdSchema })),
})
export type TransactionView = z.infer<typeof transactionViewSchema>

/** Response of `GET /api/ledger/transactions`: one page, newest first, and how many there are in all. */
export const transactionsResponseSchema = z.object({
  transactions: z.array(transactionViewSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
})
export type TransactionsResponse = z.infer<typeof transactionsResponseSchema>

/** The open suspense of one age bucket: how many payments' money sits there and how much. */
export const suspenseAgeBucketViewSchema = z.object({
  bucket: z.enum(SuspenseAgeBucket),
  count: z.number().int().nonnegative(),
  amount: minorUnitsSchema,
})
export type SuspenseAgeBucketView = z.infer<typeof suspenseAgeBucketViewSchema>

/** One rail's open suspense by age, every bucket in order from youngest to oldest. One currency per rail. */
export const railSuspenseAgingSchema = z.object({
  rail: z.enum(RailName),
  currency: currencySchema,
  buckets: z.array(suspenseAgeBucketViewSchema),
})
export type RailSuspenseAging = z.infer<typeof railSuspenseAgingSchema>

/** Response of `GET /api/ledger/suspense-aging`. `asOf` is the time the ages were measured from. */
export const suspenseAgingResponseSchema = z.object({ asOf: isoDateSchema, rails: z.array(railSuspenseAgingSchema) })
export type SuspenseAgingResponse = z.infer<typeof suspenseAgingResponseSchema>

/**
 * One check: the account's ledger balance (actual) against the sum of the payments in the matching states
 * (expected). `difference` is balance minus payments; zero means reconciled.
 */
export const reconciliationLineSchema = z.object({
  check: z.enum(ReconciliationCheck),
  accountName: z.string().min(1),
  ledgerBalance: minorUnitsSchema,
  paymentTotal: minorUnitsSchema,
  paymentCount: z.number().int().nonnegative(),
  difference: minorUnitsSchema,
})
export type ReconciliationLine = z.infer<typeof reconciliationLineSchema>

/** The checks of one rail, all in the rail's currency. */
export const railReconciliationSchema = z.object({
  rail: z.enum(RailName),
  currency: currencySchema,
  lines: z.array(reconciliationLineSchema),
})
export type RailReconciliation = z.infer<typeof railReconciliationSchema>

/** Response of `GET /api/ledger/reconciliation`. Each rail's figures come from one database snapshot. */
export const reconciliationResponseSchema = z.object({ asOf: isoDateSchema, rails: z.array(railReconciliationSchema) })
export type ReconciliationResponse = z.infer<typeof reconciliationResponseSchema>
