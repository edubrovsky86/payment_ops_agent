import { z } from 'zod'

/** Schema and type for the id of a ledger account. */
export const accountIdSchema = z.string().min(1).brand<'AccountId'>()
export type AccountId = z.infer<typeof accountIdSchema>

/** Schema and type for the id of a payment. */
export const paymentIdSchema = z.string().min(1).brand<'PaymentId'>()
export type PaymentId = z.infer<typeof paymentIdSchema>

/** Schema and type for the id of a case. */
export const caseIdSchema = z.string().min(1).brand<'CaseId'>()
export type CaseId = z.infer<typeof caseIdSchema>

/** Schema and type for the id of a ledger transaction. */
export const transactionIdSchema = z.string().min(1).brand<'TransactionId'>()
export type TransactionId = z.infer<typeof transactionIdSchema>

/** Schema and type for the id of a proposal. */
export const proposalIdSchema = z.string().min(1).brand<'ProposalId'>()
export type ProposalId = z.infer<typeof proposalIdSchema>

/** Schema and type for the id of a rail message. Replaying the same message keeps the same id. */
export const railEventIdSchema = z.string().min(1).brand<'RailEventId'>()
export type RailEventId = z.infer<typeof railEventIdSchema>

/** Schema and type for the id of a request to reverse a ledger transaction. */
export const reversalRequestIdSchema = z.string().min(1).brand<'ReversalRequestId'>()
export type ReversalRequestId = z.infer<typeof reversalRequestIdSchema>
