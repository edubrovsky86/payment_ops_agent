import { NotFoundError } from '../../errors'
import { PaymentStatus } from '../../types/constants'
import { paymentIdSchema } from '../../types/ids'
import { toMinorUnits } from '../../types/money'

import type { LedgerReader, LedgerWriter } from '../../ledger/types'
import type { RailEvent } from '../../rails/types'
import type { AccountId, PaymentId, RailEventId } from '../../types/ids'
import type { MinorUnits } from '../../types/money'
import type {
  CreatePaymentRequest,
  NewPaymentEvent,
  PaymentRecord,
  PaymentStore,
  PaymentTransaction,
  StatusChange,
} from '../paymentStore'

type InboxState = 'pending' | 'applied' | 'discarded'

interface InboxEntry {
  readonly event: RailEvent
  readonly receivedAt: Date
  state: InboxState
}

/** In-memory payment store. A transaction that throws restores the payments and events it changed. */
export class MockPaymentStore implements PaymentStore {
  constructor(
    private readonly _ledger: LedgerWriter & LedgerReader,
    private readonly _clock: () => Date,
  ) {}

  public async transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    const payments = new Map(this._payments)
    const events = new Map(this._events)
    const inbox = new Map([...this._inbox].map(([id, entry]) => [id, { ...entry }]))
    try {
      return await work(this._tx())
    } catch (err) {
      this._payments = payments
      this._events = events
      this._inbox = inbox
      throw err
    }
  }

  public findPayment(paymentId: PaymentId): Promise<PaymentRecord | undefined> {
    return Promise.resolve(this._payments.get(paymentId))
  }

  public listCreatedBefore(cutoff: Date, limit: number): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments()
        .filter((payment) => payment.status === PaymentStatus.Created && new Date(payment.createdAt) < cutoff)
        .slice(0, limit),
    )
  }

  public listAwaitingCase(limit: number): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments()
        .filter(
          (payment) =>
            (payment.status === PaymentStatus.Failed || payment.status === PaymentStatus.Returned) &&
            payment.caseOpenedAt === undefined,
        )
        .slice(0, limit),
    )
  }

  public markCaseOpened(paymentId: PaymentId): Promise<void> {
    const payment = this._get(paymentId)
    this._payments.set(paymentId, { ...payment, caseOpenedAt: this._clock().toISOString() })
    return Promise.resolve()
  }

  public saveInboundEvent(event: RailEvent): Promise<void> {
    if (!this._inbox.has(event.id)) this._inbox.set(event.id, { event, receivedAt: this._clock(), state: 'pending' })
    return Promise.resolve()
  }

  public listUnappliedEvents(receivedBefore: Date, limit: number): Promise<readonly RailEvent[]> {
    return Promise.resolve(
      [...this._inbox.values()]
        .filter((entry) => entry.state === 'pending' && entry.receivedAt < receivedBefore)
        .map((entry) => entry.event)
        .slice(0, limit),
    )
  }

  public discardInboundEvent(eventId: RailEventId): Promise<void> {
    const entry = this._inbox.get(eventId)
    if (entry && entry.state === 'pending') entry.state = 'discarded'
    return Promise.resolve()
  }

  /** The state of every inbox event, by event id. */
  public inboxStates(): Record<string, string> {
    return Object.fromEntries([...this._inbox].map(([id, entry]) => [id, entry.state]))
  }

  /** Every payment, in creation order. */
  public payments(): PaymentRecord[] {
    return [...this._payments.values()]
  }

  /** The recorded events, in recording order. */
  public events(): NewPaymentEvent[] {
    return [...this._events.values()]
  }

  private _tx(): PaymentTransaction {
    return {
      ledger: this._ledger,
      insertPayment: (request) => Promise.resolve(this._insert(request)),
      findByIdempotencyKey: (key) => Promise.resolve(this.payments().find((payment) => payment.idempotencyKey === key)),
      lockPayment: (id) => Promise.resolve(this._get(id)),
      lockedBalance: (accountId) => this._balance(accountId),
      updateStatus: (change) => Promise.resolve(this._update(change)),
      recordEvent: (event) => Promise.resolve(this._record(event)),
      claimInboundEvent: (eventId) => Promise.resolve(this._inbox.get(eventId)?.state === 'pending'),
      markInboundEventApplied: (eventId) => Promise.resolve(this._setState(eventId, 'applied')),
    }
  }

  private _insert(request: CreatePaymentRequest): PaymentRecord | undefined {
    if (this.payments().some((payment) => payment.idempotencyKey === request.idempotencyKey)) return undefined
    const id = paymentIdSchema.parse(`payment-${this._payments.size + 1}`)
    const record: PaymentRecord = {
      id,
      idempotencyKey: request.idempotencyKey,
      rail: request.rail,
      status: PaymentStatus.Created,
      amount: request.amount,
      currency: request.currency,
      debitAccountId: request.debitAccountId,
      debtor: request.debtor,
      creditor: request.creditor,
      remittanceText: request.remittanceText,
      ...(request.resendsPaymentId ? { resendsPaymentId: request.resendsPaymentId } : {}),
      createdAt: this._clock().toISOString(),
    }
    this._payments.set(id, record)
    return record
  }

  private _get(id: PaymentId): PaymentRecord {
    const payment = this._payments.get(id)
    if (!payment) throw new NotFoundError(`Payment not found: ${id}`)
    return payment
  }

  private async _balance(accountId: AccountId): Promise<MinorUnits> {
    return toMinorUnits((await this._ledger.getBalance(accountId)).amount)
  }

  private _update(change: StatusChange): void {
    const payment = this._get(change.paymentId)
    this._payments.set(change.paymentId, {
      ...payment,
      status: change.status,
      ...(change.settledAt ? { settledAt: change.settledAt.toISOString() } : {}),
    })
  }

  private _setState(eventId: RailEventId, state: InboxState): void {
    const entry = this._inbox.get(eventId)
    if (entry) entry.state = state
  }

  private _record(event: NewPaymentEvent): boolean {
    if (this._events.has(event.id)) return false
    this._events.set(event.id, event)
    return true
  }

  private _payments = new Map<PaymentId, PaymentRecord>()
  private _events = new Map<string, NewPaymentEvent>()
  private _inbox = new Map<string, InboxEntry>()
}
