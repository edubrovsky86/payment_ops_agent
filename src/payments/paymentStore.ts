import type { LedgerWriter } from '../ledger/types'
import type { ReasonCode } from '../rails/reason-codes'
import type { Party, Payment, PaymentEventType } from '../types/evidence'
import type { PaymentStatus, RailName } from '../types/constants'
import type { AccountId, PaymentId } from '../types/ids'
import type { Currency, MinorUnits } from '../types/money'

/** A request to create a payment. The `idempotencyKey` makes a retried request return the original payment. */
export interface CreatePaymentRequest {
  readonly idempotencyKey: string
  readonly rail: RailName
  /** The customer ledger account that pays. */
  readonly debitAccountId: AccountId
  readonly amount: MinorUnits
  readonly currency: Currency
  readonly debtor: Party
  readonly creditor: Party
  readonly remittanceText: string
  /** Set when the payment is a `resend_corrected` fix of an earlier payment. */
  readonly resendsPaymentId?: PaymentId
}

/** A stored payment: the public `Payment` plus what the payment service needs. */
export interface PaymentRecord extends Payment {
  readonly idempotencyKey: string
  readonly debitAccountId: AccountId
}

/** A state change or rail message to record. Recording the same `id` twice stores it once. */
export interface NewPaymentEvent {
  readonly id: string
  readonly paymentId: PaymentId
  readonly type: PaymentEventType
  readonly reasonCode?: ReasonCode
  readonly occurredAt: Date
}

/** A new status, and for a settlement the time the rail confirmed it. */
export interface StatusChange {
  readonly paymentId: PaymentId
  readonly status: PaymentStatus
  readonly settledAt?: Date
}

/** Storage of payments. Every write goes through `transaction`, so postings and status commit together. */
export interface PaymentStore {
  /**
   * Lists payments still in `created` since before `cutoff`: the rail never took them, or the process stopped
   * between the hold and the submit.
   * @param cutoff - only payments created before this time
   * @returns the payments, oldest first
   */
  listCreatedBefore(cutoff: Date): Promise<readonly PaymentRecord[]>

  /**
   * Lists payments whose money is in suspense and whose case may need opening: `failed` and `returned`.
   * @returns the payments, oldest first
   */
  listAwaitingCase(): Promise<readonly PaymentRecord[]>

  /**
   * Runs `work` in one database transaction: it commits when `work` resolves and rolls back when it throws.
   * @param work - the reads and writes of one operation
   * @returns what `work` returns
   */
  transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T>
}

/** The reads and writes of one open payment transaction. */
export interface PaymentTransaction {
  /** The ledger bound to this transaction, so its postings commit or roll back with the other writes. */
  readonly ledger: LedgerWriter

  /**
   * Stores a new payment in status `created`.
   * @param request - the payment to create
   * @returns the payment, or undefined when its idempotency key already exists
   */
  insertPayment(request: CreatePaymentRequest): Promise<PaymentRecord | undefined>

  /**
   * Looks a payment up by idempotency key.
   * @param idempotencyKey - the key of the create request
   * @returns the payment, or undefined
   */
  findByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | undefined>

  /**
   * Reads a payment and locks it until the transaction ends, so concurrent events for it run one at a time.
   * @param paymentId - the payment
   * @returns the payment
   * @throws NotFoundError when it does not exist
   */
  lockPayment(paymentId: PaymentId): Promise<PaymentRecord>

  /**
   * Locks an account and sums its entries, so two payments cannot spend the same money.
   * @param accountId - the account
   * @returns the balance in minor units of the account's currency
   */
  lockedBalance(accountId: AccountId): Promise<MinorUnits>

  /**
   * Changes a payment's status.
   * @param change - the new status
   */
  updateStatus(change: StatusChange): Promise<void>

  /**
   * Records a payment event.
   * @param event - the event
   * @returns true when it was new, false when an event with the same id was already recorded
   */
  recordEvent(event: NewPaymentEvent): Promise<boolean>
}
