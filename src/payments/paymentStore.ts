import type { RailEvent } from '../rails/railEvent'
import type { LedgerWriter } from '../ledger/ledgerWriter'
import type { ReasonCode } from '../rails/reasonCodes'
import type { Party, Payment, PaymentEventType } from '../types/payment'
import type { PaymentStatus } from '../types/paymentStatus'
import type { RailName } from '../types/railName'
import type { AccountId, PaymentId, RailEventId } from '../types/entityIds'
import type { Currency } from '../types/currency'
import type { MinorUnits } from '../types/minorUnits'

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
  /** When the case of a failed or returned payment was opened. Absent until then. */
  readonly caseOpenedAt?: string
}

/** A pending inbox event and how it has fared so far. */
export interface PendingInboundEvent {
  readonly event: RailEvent
  /** Failed replays so far. */
  readonly attempts: number
  readonly receivedAt: Date
}

/** An inbox row whose payload cannot be read as a rail event. */
export interface MalformedInboundEvent {
  readonly id: string
  readonly error: string
}

/** Answer of `PaymentStore.listPendingEvents`. */
export interface PendingEventsPage {
  readonly events: readonly PendingInboundEvent[]
  readonly malformed: readonly MalformedInboundEvent[]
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
   * Looks a payment up.
   * @param paymentId - the payment
   * @returns the payment, or undefined
   */
  findPayment(paymentId: PaymentId): Promise<PaymentRecord | undefined>

  /**
   * Lists payments still in `created` since before `cutoff`: the rail never took them, or the process stopped
   * between the hold and the submit.
   * @param cutoff - only payments created before this time
   * @param limit - the most payments to return
   * @returns the payments, oldest first
   */
  listCreatedBefore(cutoff: Date, limit: number): Promise<readonly PaymentRecord[]>

  /**
   * Lists payments with money in suspense (`failed` or `returned`) whose case is not known to be open.
   * @param limit - the most payments to return
   * @returns the payments, oldest first
   */
  listAwaitingCase(limit: number): Promise<readonly PaymentRecord[]>

  /**
   * Notes that a payment's case exists.
   * @param paymentId - the payment
   */
  markCaseOpened(paymentId: PaymentId): Promise<void>

  /**
   * Stores a rail event in the inbox before it is applied, in its own short transaction. Storing the same event
   * id again changes nothing.
   * @param event - the rail event
   */
  saveInboundEvent(event: RailEvent): Promise<void>

  /**
   * Lists the pending inbox events (neither applied nor discarded) of the payments whose oldest pending event was
   * received before `receivedBefore`. Payments whose oldest event has failed the fewest replays come first, so a
   * payment that keeps failing cannot starve the others. A row whose payload is not a rail event is reported in
   * `malformed`, not thrown.
   * @param receivedBefore - only payments whose oldest pending event is older than this
   * @param limit - the most payments to return
   * @returns each payment's pending events in arrival order, and the unreadable rows
   */
  listPendingEvents(receivedBefore: Date, limit: number): Promise<PendingEventsPage>

  /**
   * Counts a failed replay of an inbox event.
   * @param eventId - the rail event id
   * @param error - what went wrong
   * @returns how many replays of the event have failed, this one included
   */
  recordReplayFailure(eventId: string, error: string): Promise<number>

  /**
   * Marks an inbox event as one that will not be applied. An applied event stays applied.
   * @param eventId - the inbox row id
   * @param reason - why, for the operator
   */
  discardInboundEvent(eventId: string, reason: string): Promise<void>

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
   * Locks an inbox event, to apply it at most once.
   * @param eventId - the rail event id
   * @returns true when the event is stored and neither applied nor discarded
   */
  claimInboundEvent(eventId: RailEventId): Promise<boolean>

  /**
   * Marks an inbox event as applied. Call it in the transaction that posts the event's entries.
   * @param eventId - the rail event id
   */
  markInboundEventApplied(eventId: RailEventId): Promise<void>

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
