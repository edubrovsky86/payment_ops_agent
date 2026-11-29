import { NotFoundError } from '../../errors'
import { PaymentStatus } from '../../types/constants'
import { paymentIdSchema } from '../../types/ids'
import { toMinorUnits } from '../../types/money'

import type { LedgerReader, LedgerWriter } from '../../ledger/types'
import type { AccountId, PaymentId } from '../../types/ids'
import type { MinorUnits } from '../../types/money'
import type {
  CreatePaymentRequest,
  NewPaymentEvent,
  PaymentRecord,
  PaymentStore,
  PaymentTransaction,
  StatusChange,
} from '../paymentStore'

/** In-memory payment store. A transaction that throws restores the payments and events it changed. */
export class MockPaymentStore implements PaymentStore {
  constructor(
    private readonly _ledger: LedgerWriter & LedgerReader,
    private readonly _clock: () => Date,
  ) {}

  public async transaction<T>(work: (tx: PaymentTransaction) => Promise<T>): Promise<T> {
    const payments = new Map(this._payments)
    const events = new Map(this._events)
    try {
      return await work(this._tx())
    } catch (err) {
      this._payments = payments
      this._events = events
      throw err
    }
  }

  public listCreatedBefore(cutoff: Date): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments().filter(
        (payment) => payment.status === PaymentStatus.Created && new Date(payment.createdAt) < cutoff,
      ),
    )
  }

  public listAwaitingCase(): Promise<readonly PaymentRecord[]> {
    return Promise.resolve(
      this.payments().filter(
        (payment) => payment.status === PaymentStatus.Failed || payment.status === PaymentStatus.Returned,
      ),
    )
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

  private _record(event: NewPaymentEvent): boolean {
    if (this._events.has(event.id)) return false
    this._events.set(event.id, event)
    return true
  }

  private _payments = new Map<PaymentId, PaymentRecord>()
  private _events = new Map<string, NewPaymentEvent>()
}
